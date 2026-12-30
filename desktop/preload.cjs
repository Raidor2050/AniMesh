const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('animeshDesktop', {
  ready: () => ipcRenderer.send('animesh:ready'),
})
