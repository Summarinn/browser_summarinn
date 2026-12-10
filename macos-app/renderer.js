const tabs = [];
let activeTabId = null;
let nextTabId = 1;
const tabStrip = document.getElementById('tabs');
const browserArea = document.getElementById('browser-area');
const welcome = document.getElementById('welcome');
const address = document.getElementById('address');
const statusLine = document.getElementById('status');
const drawer = document.getElementById('screenshot-drawer');
const screenshotList = document.getElementById('screenshot-list');

function setStatus(message, kind = 'info') {
  statusLine.textContent = message;
  statusLine.className = `status ${kind}`;
}

function activeTab() { return tabs.find(tab => tab.id === activeTabId) || null; }

function faviconFor(url) {
  try { return new URL(url).hostname.slice(0, 1).toUpperCase(); } catch { return 'P'; }
}

function createTab(url = 'https://www.google.com', uploadPath = null) {
  const id = nextTabId++;
  const tab = { id, url, title: 'Tab baru', uploadPath, webview: document.createElement('webview') };
  tab.button = document.createElement('div');
  tab.button.className = 'tab';
  tab.button.setAttribute('role', 'tab');
  tab.button.innerHTML = '<span class="favicon"></span><span class="tab-title"></span><button class="tab-close" title="Tutup tab" aria-label="Tutup tab">×</button>';
  tab.button.addEventListener('click', event => {
    if (event.target.closest('.tab-close')) { event.stopPropagation(); closeTab(id); }
    else selectTab(id);
  });
  tab.webview.className = 'webview';
  tab.webview.setAttribute('partition', 'persist:pkn-browser');
  tab.webview.setAttribute('allowpopups', '');
  tab.webview.setAttribute('src', url);
  tab.webview.style.display = 'none';

  tab.webview.addEventListener('page-title-updated', event => {
    tab.title = event.title || 'Tab';
    updateTabPresentation(tab);
  });
  tab.webview.addEventListener('did-navigate', event => {
    tab.url = event.url;
    if (activeTabId === id) address.value = event.url;
    updateTabPresentation(tab);
  });
  tab.webview.addEventListener('did-navigate-in-page', event => {
    tab.url = event.url;
    if (activeTabId === id) address.value = event.url;
  });
  tab.webview.addEventListener('dom-ready', () => {
    if (activeTabId === id) updateActiveWebviewId();
    if (tab.uploadPath) {
      const screenshot = tab.uploadPath;
      tab.uploadPath = null;
      const webContentsId = tab.webview.getWebContentsId();
      window.pkn.uploadToLens(webContentsId, screenshot)
        .then(() => setStatus('Screenshot sudah dikirim ke Google Lens. Tunggu hasilnya di halaman.', 'success'))
        .catch(error => setStatus(error.message || 'Upload otomatis gagal; Anda dapat memilih screenshot dari panel.', 'error'));
    }
  });
  tab.webview.addEventListener('did-fail-load', event => {
    if (event.errorCode !== -3 && activeTabId === id) setStatus(`Halaman tidak dapat dimuat: ${event.errorDescription}`, 'error');
  });
  tab.webview.addEventListener('new-window', event => createTab(event.url));

  tabs.push(tab);
  tabStrip.appendChild(tab.button);
  browserArea.appendChild(tab.webview);
  welcome.style.display = 'none';
  selectTab(id);
  return tab;
}

function updateTabPresentation(tab) {
  tab.button.querySelector('.tab-title').textContent = tab.title || 'Tab';
  tab.button.querySelector('.favicon').textContent = faviconFor(tab.url);
  tab.button.title = tab.url;
}

function selectTab(id) {
  activeTabId = id;
  for (const tab of tabs) {
    const selected = tab.id === id;
    tab.button.classList.toggle('active', selected);
    tab.webview.style.display = selected ? 'flex' : 'none';
  }
  const tab = activeTab();
  if (!tab) return;
  address.value = tab.url;
  welcome.style.display = tabs.length ? 'none' : 'grid';
  updateActiveWebviewId();
  updateNavigationButtons();
}

function updateActiveWebviewId() {
  const tab = activeTab();
  if (!tab) return;
  try { window.pkn.setActiveWebview(tab.webview.getWebContentsId()); } catch { }
}

function updateNavigationButtons() {
  const tab = activeTab();
  if (!tab) return;
  document.getElementById('back').disabled = !tab.webview.canGoBack();
  document.getElementById('forward').disabled = !tab.webview.canGoForward();
}

function closeTab(id) {
  const index = tabs.findIndex(tab => tab.id === id);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  tab.button.remove();
  tab.webview.remove();
  if (tabs.length === 0) {
    welcome.style.display = 'grid';
    activeTabId = null;
    address.value = '';
    createTab('https://www.google.com');
  } else if (activeTabId === id) {
    selectTab(tabs[Math.max(0, index - 1)].id);
  }
}

function normalizeUrl(input) {
  const value = input.trim();
  if (!value) return 'https://www.google.com';
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[\w-]+\.[\w.-]+(?::\d+)?(?:\/.*)?$/.test(value) && !value.includes(' ')) return `https://${value}`;
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}

function openLensWithScreenshot(filePath) {
  addScreenshotToDrawer(filePath);
  createTab('https://lens.google.com/upload', filePath);
  setStatus('Membuka Google Lens dan mengunggah screenshot…');
}

async function addScreenshotToDrawer(filePath) {
  await renderScreenshotList();
  drawer.classList.remove('hidden');
  setTimeout(() => drawer.classList.add('hidden'), 4500);
}

async function renderScreenshotList() {
  const files = await window.pkn.getScreenshots();
  screenshotList.replaceChildren();
  if (!files.length) {
    screenshotList.innerHTML = '<div class="empty-list">Belum ada screenshot tersimpan.</div>';
    return;
  }
  for (const filePath of files) {
    const base64 = await window.pkn.readScreenshot(filePath);
    if (!base64) continue;
    const item = document.createElement('div');
    item.className = 'screenshot-item';
    const image = document.createElement('img');
    image.alt = 'Pratinjau screenshot';
    image.src = `data:image/png;base64,${base64}`;
    const meta = document.createElement('div');
    meta.className = 'screenshot-meta';
    const filename = document.createElement('span');
    filename.className = 'filename';
    filename.textContent = filePath.split(/[\\/]/).pop();
    const lens = document.createElement('button');
    lens.textContent = 'Buka di Lens';
    lens.addEventListener('click', () => createTab('https://lens.google.com/upload', filePath));
    const remove = document.createElement('button');
    remove.textContent = 'Hapus';
    remove.addEventListener('click', async () => {
      await window.pkn.deleteScreenshot(filePath);
      renderScreenshotList();
    });
    meta.append(filename, lens, remove);
    item.append(image, meta);
    screenshotList.appendChild(item);
  }
}

async function takeScreenshot() {
  setStatus('Mengambil screenshot layar…');
  try {
    const filePath = await window.pkn.captureScreenshot();
    openLensWithScreenshot(filePath);
  } catch (error) {
    setStatus(error.message || 'Screenshot gagal. Pastikan izin Screen Recording diaktifkan.', 'error');
  }
}

document.getElementById('new-tab').addEventListener('click', () => createTab());
document.getElementById('lens-button').addEventListener('click', takeScreenshot);
document.getElementById('welcome-lens').addEventListener('click', takeScreenshot);
document.getElementById('reload').addEventListener('click', () => activeTab()?.webview.reload());
document.getElementById('back').addEventListener('click', () => { const tab = activeTab(); if (tab?.webview.canGoBack()) tab.webview.goBack(); });
document.getElementById('forward').addEventListener('click', () => { const tab = activeTab(); if (tab?.webview.canGoForward()) tab.webview.goForward(); });
document.getElementById('home').addEventListener('click', () => { const tab = activeTab(); if (tab) tab.webview.loadURL('https://www.google.com'); else createTab(); });
document.getElementById('address-form').addEventListener('submit', event => {
  event.preventDefault();
  const tab = activeTab() || createTab();
  const url = normalizeUrl(address.value);
  tab.webview.loadURL(url);
});
document.getElementById('screenshots-button').addEventListener('click', async () => {
  drawer.classList.toggle('hidden');
  if (!drawer.classList.contains('hidden')) renderScreenshotList();
});
document.getElementById('show-screenshots').addEventListener('click', async () => {
  drawer.classList.remove('hidden');
  renderScreenshotList();
});
document.getElementById('close-drawer').addEventListener('click', () => drawer.classList.add('hidden'));

window.addEventListener('keydown', event => {
  const modifier = event.metaKey || event.ctrlKey;
  if (modifier && event.key.toLowerCase() === 'l') {
    event.preventDefault(); address.focus(); address.select();
  } else if (modifier && event.key.toLowerCase() === 't') {
    event.preventDefault(); createTab();
  } else if (modifier && event.key.toLowerCase() === 'w') {
    event.preventDefault(); if (activeTab()) closeTab(activeTab().id);
  }
});

window.pkn.onScreenshotReady(({ filePath }) => openLensWithScreenshot(filePath));
window.pkn.onGlobalAction(action => {
  if (action === 'close-tab' && activeTab()) closeTab(activeTab().id);
});
window.pkn.onStatus(({ message, kind }) => setStatus(message, kind));
window.pkn.onShortcutStatus(entries => {
  const failed = entries.filter(entry => !entry.registered).map(entry => entry.accelerator.replace('Alt', 'Option'));
  if (failed.length) setStatus(`Sebagian shortcut tidak tersedia (mungkin dipakai aplikasi lain): ${failed.join(', ')}`, 'error');
  else setStatus('Shortcut global aktif: Shift+Option+Z screenshot → Lens · X tutup tab · Q/E scroll · R refresh · C minimize/restore.', 'success');
});

async function waitForTestCondition(condition, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await condition();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for CI test condition${lastError ? `: ${lastError.message}` : ''}`);
}

async function triggerHotkeyForTest(accelerator, condition) {
  const nativeAttempt = await window.pkn.sendNativeTestShortcut(accelerator);
  if (nativeAttempt.sent) {
    try {
      await waitForTestCondition(condition, 5000);
      return { method: 'native-os-keystroke' };
    } catch { }
  }
  if (!await window.pkn.triggerTestShortcut(accelerator)) {
    throw new Error(`Shortcut callback ${accelerator} tidak dapat dijalankan.`);
  }
  await waitForTestCondition(condition);
  return { method: 'registered-callback-fallback', nativeAttempt };
}

window.pkn.onTestStart(async () => {
  const results = { ok: false, checks: {}, errors: [] };
  try {
    const shortcutStatus = await window.pkn.getTestShortcutStatus();
    const expectedShortcuts = ['Shift+Alt+Z', 'Shift+Alt+X', 'Shift+Alt+Q', 'Shift+Alt+E', 'Shift+Alt+R', 'Shift+Alt+C', 'Shift+Alt+W', 'Shift+Alt+A', 'Shift+Alt+S', 'Shift+Alt+D'];
    const missing = expectedShortcuts.filter(key => !shortcutStatus.some(item => item.accelerator === key && item.registered));
    results.checks.registeredHotkeys = { expected: expectedShortcuts.length, registered: expectedShortcuts.length - missing.length, missing };
    if (missing.length) throw new Error(`Hotkey gagal terdaftar: ${missing.join(', ')}`);

    const detectorTab = activeTab();
    if (!detectorTab) throw new Error('Tab browser awal tidak tersedia.');
    detectorTab.webview.loadURL('https://meteor314.github.io/detect-tab/');
    await waitForTestCondition(async () => {
      const pageState = await detectorTab.webview.executeJavaScript(`({ready: document.readyState === 'complete', title: document.title, status: document.getElementById('visibilityStatus')?.textContent.trim()})`);
      return pageState.ready && pageState.title.includes('DetectTab') && pageState.status ? pageState : false;
    });
    await new Promise(resolve => setTimeout(resolve, 700));
    const before = await detectorTab.webview.executeJavaScript(`({visibility: document.visibilityState, status: document.getElementById('visibilityStatus')?.textContent.trim(), changes: Number(document.getElementById('changeCount')?.textContent || 0), log: document.getElementById('eventLog')?.innerText || ''})`);
    results.checks.detectorLoaded = before;
    if (before.visibility !== 'visible' || before.status !== 'Visible') throw new Error(`DetectTab tidak melaporkan Visible pada tab aktif: ${JSON.stringify(before)}`);

    const screenshotHotkey = await triggerHotkeyForTest('Shift+Alt+Z', () => tabs.length === 2 && activeTab()?.url.includes('lens.google.com'));
    results.checks.screenshotHotkey = screenshotHotkey;
    const hidden = await waitForTestCondition(async () => {
      const state = await detectorTab.webview.executeJavaScript(`({visibility: document.visibilityState, status: document.getElementById('visibilityStatus')?.textContent.trim(), changes: Number(document.getElementById('changeCount')?.textContent || 0), title: document.title, log: document.getElementById('eventLog')?.innerText || ''})`);
      return state.visibility === 'hidden' && state.status === 'Hidden' && state.changes > before.changes ? state : false;
    });
    results.checks.afterScreenshotHotkey = { activeUrl: activeTab().url, detector: hidden };

    const closeHotkey = await triggerHotkeyForTest('Shift+Alt+X', () => tabs.length === 1 && activeTab()?.id === detectorTab.id);
    results.checks.closeTabHotkey = closeHotkey;
    const visibleAgain = await waitForTestCondition(async () => {
      const state = await detectorTab.webview.executeJavaScript(`({visibility: document.visibilityState, status: document.getElementById('visibilityStatus')?.textContent.trim(), changes: Number(document.getElementById('changeCount')?.textContent || 0), title: document.title, log: document.getElementById('eventLog')?.innerText || ''})`);
      return state.visibility === 'visible' && state.status === 'Visible' && state.changes > hidden.changes ? state : false;
    });
    results.checks.afterCloseLensShortcut = { activeTabCount: tabs.length, detector: visibleAgain };
    results.ok = true;
  } catch (error) {
    results.errors.push(error.message || String(error));
  }
  await window.pkn.reportTestResults(results);
});

createTab('https://www.google.com');
