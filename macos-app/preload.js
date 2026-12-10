const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pkn', {
  captureScreenshot: () => ipcRenderer.invoke('capture-screen'),
  uploadToLens: (webContentsId, filePath) => ipcRenderer.invoke('upload-lens', webContentsId, filePath),
  readScreenshot: filePath => ipcRenderer.invoke('read-screenshot', filePath),
  getScreenshots: () => ipcRenderer.invoke('get-screenshots'),
  deleteScreenshot: filePath => ipcRenderer.invoke('delete-screenshot', filePath),
  setActiveWebview: id => ipcRenderer.send('active-webview', id),
  requestScreenshot: () => ipcRenderer.send('request-screenshot'),
  registerShortcuts: () => ipcRenderer.send('register-shortcuts'),
  getTestShortcutStatus: () => ipcRenderer.invoke('test-shortcut-status'),
  triggerTestShortcut: accelerator => ipcRenderer.invoke('test-trigger-shortcut', accelerator),
  sendNativeTestShortcut: accelerator => ipcRenderer.invoke('test-send-native-shortcut', accelerator),
  reportTestResults: results => ipcRenderer.invoke('test-report-results', results),
  onTestStart: callback => ipcRenderer.on('test-start', () => callback()),
  onScreenshotReady: callback => ipcRenderer.on('screenshot-ready', (_event, data) => callback(data)),
  onGlobalAction: callback => ipcRenderer.on('global-action', (_event, action) => callback(action)),
  onStatus: callback => ipcRenderer.on('app-status', (_event, data) => callback(data)),
  onShortcutStatus: callback => ipcRenderer.on('shortcut-status', (_event, data) => callback(data))
});
