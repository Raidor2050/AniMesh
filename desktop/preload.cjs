const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('animeshDesktop', {
  ready: () => ipcRenderer.send('animesh:ready'),
  checkForUpdates: () => ipcRenderer.send('animesh:update-check'),
  downloadUpdate: () => ipcRenderer.send('animesh:update-download'),
  installUpdate: () => ipcRenderer.send('animesh:update-install'),
  onUpdate: listener => ipcRenderer.on('animesh:update', (_event, status) => listener(status)),
})
