import { app, shell, BrowserWindow, ipcMain, dialog, protocol, net } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import {
  initDatabase,
  createJob,
  getAllJobs,
  getJob,
  updateJob,
  deleteJob,
  getSetting,
  setSetting,
  getAllSettings
} from './database'
import { startDownload, cancelDownload, retryDownload } from './ytdlp'
import { existsSync, unlinkSync, statSync } from 'fs'
import { pathToFileURL } from 'url'

let mainWindow: BrowserWindow | null = null

// Register custom protocol scheme BEFORE app is ready
// This must be called before app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-video',
    privileges: {
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true
    }
  }
])

function createWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 800,
    minWidth: 1000,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Register custom protocol handler for local video files
function registerVideoProtocol(): void {
  protocol.handle('local-video', async (request) => {
    // URL format: local-video://jobId
    const jobId = request.url.replace('local-video://', '')
    
    try {
      const job = getJob(jobId)
      if (!job || !job.file_path) {
        return new Response('Job not found', { status: 404 })
      }
      
      // Use pathToFileURL for proper file:// URL formatting
      const fileUrl = pathToFileURL(job.file_path).href
      return net.fetch(fileUrl)
    } catch (error) {
      console.error('Error serving video:', error)
      return new Response('File not found', { status: 404 })
    }
  })
}

// Setup IPC handlers
function setupIpcHandlers(): void {
  // Job handlers
  ipcMain.handle('jobs:create', async (_event, url: string) => {
    const job = createJob(url)
    // Start download in background (don't await)
    startDownload(job.id, url, mainWindow).catch((err) => {
      console.error('Download error:', err)
    })
    return job
  })

  ipcMain.handle('jobs:getAll', async () => {
    const jobs = getAllJobs()
    // Update file sizes for completed jobs
    for (const job of jobs) {
      if (job.status === 'completed' && job.file_path && existsSync(job.file_path)) {
        try {
          const stats = statSync(job.file_path)
          if (job.file_size !== stats.size) {
            updateJob(job.id, { file_size: stats.size })
            job.file_size = stats.size
          }
        } catch {
          // Ignore errors
        }
      }
    }
    return jobs
  })

  ipcMain.handle('jobs:get', async (_event, id: string) => {
    return getJob(id)
  })

  ipcMain.handle('jobs:delete', async (_event, id: string) => {
    const job = getJob(id)
    if (job) {
      // Cancel if downloading
      cancelDownload(id)
      
      // Delete file if exists
      if (job.file_path) {
        console.log(`Attempting to delete file: ${job.file_path}`)
        if (existsSync(job.file_path)) {
          try {
            unlinkSync(job.file_path)
            console.log(`Successfully deleted file: ${job.file_path}`)
          } catch (err) {
            console.error(`Failed to delete file: ${job.file_path}`, err)
          }
        } else {
          console.log(`File not found (already deleted?): ${job.file_path}`)
        }
      }
      
      // Delete job from database
      deleteJob(id)
      console.log(`Deleted job: ${id}`)
    }
    return true
  })

  ipcMain.handle('jobs:cancel', async (_event, id: string) => {
    return cancelDownload(id)
  })

  ipcMain.handle('jobs:retry', async (_event, id: string) => {
    return retryDownload(id)
  })

  // Settings handlers
  ipcMain.handle('settings:get', async () => {
    return getAllSettings()
  })

  ipcMain.handle('settings:setDownloadDirectory', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Download Directory'
    })

    if (!result.canceled && result.filePaths.length > 0) {
      const dir = result.filePaths[0]
      setSetting('downloadDirectory', dir)
      return dir
    }
    return getSetting('downloadDirectory')
  })

  // File handlers
  ipcMain.handle('file:getVideoPath', async (_event, jobId: string) => {
    const job = getJob(jobId)
    if (job && job.file_path && existsSync(job.file_path)) {
      // Return URL using job ID - the protocol handler will look up the actual path
      return `local-video://${jobId}`
    }
    return null
  })

  ipcMain.handle('file:openInFolder', async (_event, filePath: string) => {
    if (existsSync(filePath)) {
      shell.showItemInFolder(filePath)
    }
  })
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Initialize database
  initDatabase()

  // Register custom protocol handler
  registerVideoProtocol()

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Setup IPC handlers
  setupIpcHandlers()

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
