// AniMesh for Windows: the web build in a window that can hear the PC.
const { app, BrowserWindow, Menu, desktopCapturer, ipcMain, net, powerSaveBlocker, protocol, screen, session, shell } = require('electron')
const { autoUpdater } = require('electron-updater')
const path = require('path')
const { pathToFileURL } = require('url')

const ORIGIN = 'app://animesh'
const webDir = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

/** app://animesh/AniMesh/x → <web build>/x, never outside it. */
function serve(request) {
  const relative = decodeURIComponent(new URL(request.url).pathname).replace(/^\/(AniMesh\/)?/, '') || 'index.html'
  const file = path.join(webDir, relative)
  if (!file.startsWith(webDir + path.sep)) return new Response('Not found', { status: 404 })
  return net.fetch(pathToFileURL(file).toString())
}

/** Updates come from this project's GitHub releases; nothing installs unasked. */
function setUpUpdates() {
  autoUpdater.autoDownload = false
  const send = status => BrowserWindow.getAllWindows()[0]?.webContents.send('animesh:update', status)
  const failed = () => send({ state: 'error', message: 'Could not reach the update server. Check your connection and try again.' })
  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }))
  autoUpdater.on('update-available', info => send({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => send({ state: 'latest' }))
  autoUpdater.on('download-progress', p => send({ state: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', info => send({ state: 'ready', version: info.version }))
  autoUpdater.on('error', failed)

  ipcMain.on('animesh:update-check', () => {
    if (!app.isPackaged) return send({ state: 'error', message: 'Updates work in the installed app only.' })
    autoUpdater.checkForUpdates().catch(() => {}) // reported by the error event
  })
  ipcMain.on('animesh:update-download', () => {
    send({ state: 'downloading', percent: 0 })
    autoUpdater.downloadUpdate().catch(() => {})
  })
  ipcMain.on('animesh:update-install', () => autoUpdater.quitAndInstall(true, true))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 480, minHeight: 360,
    backgroundColor: '#000000',
    title: 'AniMesh',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      backgroundThrottling: false, // keep animating behind other windows
    },
  })

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen())
      event.preventDefault()
    } else if (input.control && input.shift && input.key.toLowerCase() === 'm') {
      const displays = screen.getAllDisplays()
      const current = screen.getDisplayMatching(win.getBounds())
      const next = displays[(displays.findIndex(d => d.id === current.id) + 1) % displays.length]
      const full = win.isFullScreen()
      win.setFullScreen(false)
      win.setBounds(next.workArea)
      win.setFullScreen(full)
      event.preventDefault()
    }
  })

  // links leave the app; the app itself never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN)) event.preventDefault()
  })

  win.loadURL(`${ORIGIN}/AniMesh/index.html`)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) { if (win.isMinimized()) win.restore(); win.focus() }
  })

  app.whenReady().then(() => {
    protocol.handle('app', serve)
    Menu.setApplicationMenu(null)
    powerSaveBlocker.start('prevent-display-sleep')

    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
      // the app hears the PC through loopback only, so a microphone is refused
      const microphone = permission === 'media' && details.mediaTypes?.includes('audio')
      callback(!microphone && ['media', 'fullscreen', 'display-capture'].includes(permission) && (details.requestingUrl || '').startsWith(ORIGIN))
    })
    // getDisplayMedia gets the PC's own audio straight away, with no picker
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then(sources => callback({ video: sources[0], audio: 'loopback' }))
        .catch(() => callback({}))
    })
    // capture needs a user gesture; grant one once the app says it is ready
    ipcMain.on('animesh:ready', event => {
      event.sender.executeJavaScript('window.dispatchEvent(new Event("animesh:autostart"))', true)
    })

    setUpUpdates()
    createWindow()
  })

  app.on('window-all-closed', () => app.quit())
}
