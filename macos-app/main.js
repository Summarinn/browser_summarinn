const { app, BrowserWindow, globalShortcut, desktopCapturer, screen, ipcMain, webContents } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

let mainWindow;
let activeWebContentsId = null;
let captureInProgress = false;
const TEST_MODE = process.env.PKN_TEST_MODE === '1';
const shortcutCallbacks = new Map();
const screenshotDir = () => path.join(app.getPath('userData'), 'Screenshots');

function sendStatus(message, kind = 'info') {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-status', { message, kind });
  }
}

function getActivePage() {
  if (!activeWebContentsId) return null;
  try { return webContents.fromId(activeWebContentsId) || null; } catch { return null; }
}

async function captureScreen() {
  if (captureInProgress) throw new Error('Screenshot sedang diproses. Tunggu sebentar.');
  captureInProgress = true;
  try {
    await fs.mkdir(screenshotDir(), { recursive: true });
    if (TEST_MODE) {
      const filePath = path.join(screenshotDir(), 'ci-test-image.png');
      const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWQ0AAAAASUVORK5CYII=', 'base64');
      await fs.writeFile(filePath, tinyPng);
      return filePath;
    }
    const point = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(point);
    const bounds = display.bounds;
    const scale = display.scaleFactor || 1;
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.max(1, Math.ceil(bounds.width * scale)),
        height: Math.max(1, Math.ceil(bounds.height * scale))
      }
    });
    const source = sources.find(item => String(item.display_id) === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      throw new Error('Tidak ada sumber layar. Periksa izin Screen Recording untuk PKN Browser di macOS.');
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filePath = path.join(screenshotDir(), `Lens-${stamp}.png`);
    await fs.writeFile(filePath, source.thumbnail.toPNG());
    return filePath;
  } finally {
    captureInProgress = false;
  }
}

async function captureAndOpenLens() {
  try {
    const filePath = await captureScreen();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.webContents.send('screenshot-ready', { filePath });
    }
  } catch (error) {
    sendStatus(error.message || 'Screenshot gagal.', 'error');
  }
}

async function registerShortcuts() {
  const shortcuts = [
    ['Shift+Alt+Z', captureAndOpenLens],
    ['Shift+Alt+X', () => mainWindow?.webContents.send('global-action', 'close-tab')],
    ['Shift+Alt+Q', () => runOnActivePage('scroll-up')],
    ['Shift+Alt+E', () => runOnActivePage('scroll-down')],
    ['Shift+Alt+R', () => runOnActivePage('reload')],
    ['Shift+Alt+C', toggleWindow],
    ['Shift+Alt+W', () => moveWindow(0, -48)],
    ['Shift+Alt+A', () => moveWindow(-48, 0)],
    ['Shift+Alt+S', () => moveWindow(0, 48)],
    ['Shift+Alt+D', () => moveWindow(48, 0)]
  ];
  const registered = [];
  for (const [accelerator, callback] of shortcuts) {
    try {
      const ok = globalShortcut.register(accelerator, callback);
      shortcutCallbacks.set(accelerator, callback);
      registered.push({ accelerator, registered: ok });
    } catch {
      registered.push({ accelerator, registered: false });
    }
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shortcut-status', registered);
  if (TEST_MODE && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    setTimeout(() => mainWindow?.webContents.send('test-start'), 300);
  }
}

function runOnActivePage(action) {
  const page = getActivePage();
  if (!page || page.isDestroyed()) return;
  if (action === 'reload') return page.reload();
  const script = action === 'scroll-up'
    ? 'window.scrollBy({top: -Math.max(500, window.innerHeight * 0.8), behavior: "smooth"})'
    : 'window.scrollBy({top: Math.max(500, window.innerHeight * 0.8), behavior: "smooth"})';
  page.executeJavaScript(script).catch(() => {});
}

function toggleWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  } else {
    mainWindow.minimize();
  }
}

function moveWindow(dx, dy) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const [x, y] = mainWindow.getPosition();
  mainWindow.setPosition(x + dx, y + dy);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    title: 'PKN Browser',
    backgroundColor: '#10141b',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true
    }
  });

  mainWindow.webContents.on('will-attach-webview', (event, preferences) => {
    delete preferences.preload;
    preferences.nodeIntegration = false;
    preferences.contextIsolation = true;
    preferences.sandbox = true;
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.webContents.once('did-finish-load', registerShortcuts);
}

async function uploadScreenshotToLens(contentsId, filePath) {
  if (TEST_MODE) {
    sendStatus('CI test: skipped external Lens upload.');
    return;
  }
  const page = webContents.fromId(contentsId);
  if (!page || page.isDestroyed()) throw new Error('Tab Google Lens sudah ditutup.');
  if (!filePath || !filePath.startsWith(screenshotDir() + path.sep)) {
    throw new Error('File screenshot tidak valid.');
  }
  try {
    await fs.access(filePath);
    if (!page.debugger.isAttached()) page.debugger.attach('1.3');
    await page.debugger.sendCommand('DOM.enable');

    const deadline = Date.now() + 25000;
    let inputNodeId = 0;
    while (Date.now() < deadline && !inputNodeId) {
      const { root } = await page.debugger.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
      const result = await page.debugger.sendCommand('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: 'input[type="file"]'
      });
      inputNodeId = result.nodeId || 0;
      if (!inputNodeId) await new Promise(resolve => setTimeout(resolve, 350));
    }
    if (!inputNodeId) throw new Error('Kolom upload Google Lens tidak ditemukan. Coba refresh tab Lens lalu ulangi shortcut.');

    await page.debugger.sendCommand('DOM.setFileInputFiles', { files: [filePath], nodeId: inputNodeId });
    sendStatus('Screenshot diunggah. Menunggu Google Lens memproses gambar…');
    await new Promise(resolve => setTimeout(resolve, 1600));

    // Google Lens may expose the prompt as a textarea or an editable textbox.
    const promptResult = await page.executeJavaScript(`(() => {
      const selectors = ['textarea[aria-label]', 'textarea', '[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'];
      for (const selector of selectors) {
        const el = [...document.querySelectorAll(selector)].find(node => {
          const label = (node.getAttribute('aria-label') || node.getAttribute('placeholder') || '').toLowerCase();
          return node.getClientRects().length && (selector === 'textarea' || label.includes('ask') || label.includes('tanya') || label.includes('follow') || label.includes('pertanyaan') || node.getAttribute('role') === 'textbox');
        });
          if (el) {
            el.focus();
            el.click();
            return { tag: el.tagName, role: el.getAttribute('role'), label: el.getAttribute('aria-label') || '' };
          }
      }
      return null;
    })()`);

    if (promptResult) {
      const prompt = 'Jelaskan gambar ini dan berikan jawaban atau informasi yang paling relevan.';
      await page.debugger.sendCommand('Input.insertText', { text: prompt });
      await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await page.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    }
    sendStatus('Google Lens sudah menerima screenshot. Tunggu hasilnya di tab Lens.');
  } catch (error) {
    sendStatus(error.message || 'Upload otomatis gagal. Anda masih dapat mengunggah gambar secara manual di tab Lens.', 'error');
    throw error;
  }
}

ipcMain.on('active-webview', (event, id) => {
  if (Number.isInteger(id)) activeWebContentsId = id;
});
ipcMain.handle('test-shortcut-status', () => {
  if (!TEST_MODE) return [];
  return [...shortcutCallbacks.keys()].map(accelerator => ({
    accelerator,
    registered: globalShortcut.isRegistered(accelerator)
  }));
});
ipcMain.handle('test-trigger-shortcut', async (_event, accelerator) => {
  if (!TEST_MODE || !globalShortcut.isRegistered(accelerator)) return false;
  const callback = shortcutCallbacks.get(accelerator);
  if (!callback) return false;
  await callback();
  return true;
});
ipcMain.handle('test-send-native-shortcut', async (_event, accelerator) => {
  if (!TEST_MODE) return { sent: false, reason: 'CI test mode is disabled.' };
  const key = { 'Shift+Alt+Z': 'z', 'Shift+Alt+X': 'x' }[accelerator];
  if (!key) return { sent: false, reason: 'Only the two tested accelerators are allowed.' };
  return new Promise(resolve => {
    execFile('/usr/bin/osascript', ['-e', `tell application "System Events" to keystroke "${key}" using {shift down, option down}`], { timeout: 5000 }, (error, _stdout, stderr) => {
      resolve(error ? { sent: false, reason: (stderr || error.message).trim() } : { sent: true });
    });
  });
});
ipcMain.handle('test-report-results', (_event, results) => {
  if (!TEST_MODE) return false;
  console.log(`PKN_MACOS_TEST_RESULT=${JSON.stringify(results)}`);
  setTimeout(() => app.exit(results.ok ? 0 : 1), 400);
  return true;
});
ipcMain.handle('capture-screen', captureScreen);
ipcMain.handle('upload-lens', async (_event, contentsId, filePath) => {
  await uploadScreenshotToLens(contentsId, filePath);
  return true;
});
ipcMain.handle('read-screenshot', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !filePath.startsWith(screenshotDir() + path.sep)) return null;
  try { return (await fs.readFile(filePath)).toString('base64'); } catch { return null; }
});
ipcMain.handle('get-screenshots', async () => {
  try {
    const names = await fs.readdir(screenshotDir());
    return names.filter(name => name.endsWith('.png')).sort().reverse().slice(0, 12).map(name => path.join(screenshotDir(), name));
  } catch { return []; }
});
ipcMain.handle('delete-screenshot', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !filePath.startsWith(screenshotDir() + path.sep)) return false;
  try { await fs.unlink(filePath); return true; } catch { return false; }
});
ipcMain.on('request-screenshot', captureAndOpenLens);
ipcMain.on('register-shortcuts', registerShortcuts);

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
