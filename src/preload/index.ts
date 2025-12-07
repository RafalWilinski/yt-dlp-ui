import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

export interface Job {
  id: string
  url: string
  title: string | null
  status: 'pending' | 'downloading' | 'completed' | 'error'
  file_path: string | null
  file_size: number | null
  duration: number | null
  progress: number
  created_at: string
  completed_at: string | null
  error_message: string | null
}

export interface Settings {
  downloadDirectory: string
}

export interface ProgressInfo {
  jobId: string
  progress: number
  speed?: string
  eta?: string
}

// Custom APIs for renderer
const api = {
  // Job operations
  jobs: {
    create: (url: string): Promise<Job> => ipcRenderer.invoke('jobs:create', url),
    getAll: (): Promise<Job[]> => ipcRenderer.invoke('jobs:getAll'),
    get: (id: string): Promise<Job | null> => ipcRenderer.invoke('jobs:get', id),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('jobs:delete', id),
    cancel: (id: string): Promise<boolean> => ipcRenderer.invoke('jobs:cancel', id),
    retry: (id: string): Promise<boolean> => ipcRenderer.invoke('jobs:retry', id)
  },

  // Settings operations
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
    setDownloadDirectory: (): Promise<string> => ipcRenderer.invoke('settings:setDownloadDirectory')
  },

  // File operations
  file: {
    getVideoPath: (jobId: string): Promise<string | null> =>
      ipcRenderer.invoke('file:getVideoPath', jobId),
    openInFolder: (filePath: string): Promise<void> =>
      ipcRenderer.invoke('file:openInFolder', filePath)
  },

  // Event listeners
  on: {
    downloadProgress: (callback: (info: ProgressInfo) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, info: ProgressInfo): void => {
        callback(info)
      }
      ipcRenderer.on('download-progress', handler)
      return () => ipcRenderer.removeListener('download-progress', handler)
    },
    jobUpdated: (callback: (jobId: string) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, jobId: string): void => {
        callback(jobId)
      }
      ipcRenderer.on('job-updated', handler)
      return () => ipcRenderer.removeListener('job-updated', handler)
    }
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
