import { ElectronAPI } from '@electron-toolkit/preload'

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

interface Api {
  jobs: {
    create: (url: string) => Promise<Job>
    getAll: () => Promise<Job[]>
    get: (id: string) => Promise<Job | null>
    delete: (id: string) => Promise<boolean>
    cancel: (id: string) => Promise<boolean>
    retry: (id: string) => Promise<boolean>
  }
  settings: {
    get: () => Promise<Settings>
    setDownloadDirectory: () => Promise<string>
  }
  file: {
    getVideoPath: (jobId: string) => Promise<string | null>
    openInFolder: (filePath: string) => Promise<void>
  }
  on: {
    downloadProgress: (callback: (info: ProgressInfo) => void) => () => void
    jobUpdated: (callback: (jobId: string) => void) => () => void
  }
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: Api
  }
}
