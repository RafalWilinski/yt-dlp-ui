import { spawn, ChildProcess } from 'child_process'
import { BrowserWindow } from 'electron'
import { statSync, readdirSync } from 'fs'
import { updateJob, getSetting, getJob } from './database'
import { join } from 'path'

const MAX_CONCURRENT_DOWNLOADS = 2

interface ProgressInfo {
  jobId: string
  progress: number
  speed?: string
  eta?: string
}

interface QueuedJob {
  jobId: string
  url: string
}

// Map to track active downloads
const activeDownloads: Map<string, ChildProcess> = new Map()

// Queue for pending downloads
const downloadQueue: QueuedJob[] = []

// Reference to main window for IPC
let mainWindowRef: BrowserWindow | null = null

export function setMainWindow(window: BrowserWindow | null): void {
  mainWindowRef = window
}

// Process the download queue
function processQueue(): void {
  while (activeDownloads.size < MAX_CONCURRENT_DOWNLOADS && downloadQueue.length > 0) {
    const next = downloadQueue.shift()
    if (next) {
      console.log(`Starting queued download: ${next.jobId}`)
      executeDownload(next.jobId, next.url)
    }
  }
}

// Queue a download or start immediately if under limit
export async function startDownload(
  jobId: string,
  url: string,
  mainWindow: BrowserWindow | null
): Promise<void> {
  mainWindowRef = mainWindow

  // Fetch metadata first (doesn't count against concurrent limit)
  const metadata = await fetchMetadata(url)
  if (metadata) {
    updateJob(jobId, {
      title: metadata.title,
      duration: metadata.duration ? Math.round(metadata.duration) : null
    })
    mainWindow?.webContents.send('job-updated', jobId)
  }

  // Check if we can start immediately or need to queue
  if (activeDownloads.size < MAX_CONCURRENT_DOWNLOADS) {
    executeDownload(jobId, url)
  } else {
    // Queue the download
    downloadQueue.push({ jobId, url })
    updateJob(jobId, { status: 'pending' })
    console.log(`Queued download: ${jobId} (${downloadQueue.length} in queue)`)
    mainWindow?.webContents.send('job-updated', jobId)
  }
}

// Actually execute the download
function executeDownload(jobId: string, url: string): void {
  const downloadDir = getSetting('downloadDirectory') || process.cwd()

  // Output template - include job ID for easy identification
  const outputTemplate = join(downloadDir, `%(title).100s [${jobId.slice(0, 8)}].%(ext)s`)

  const args = [
    '--progress',
    '--newline',
    '--no-mtime',
    '--continue', // Resume partial downloads
    '-o',
    outputTemplate,
    '--merge-output-format',
    'mp4',
    '--print',
    'after_move:filepath',
    url
  ]

  const ytdlp = spawn('yt-dlp', args)
  activeDownloads.set(jobId, ytdlp)

  // Update status to downloading
  updateJob(jobId, { status: 'downloading', error_message: null })
  sendProgressUpdate({ jobId, progress: 0 })

  let lastProgress = 0
  let finalFilePath: string | null = null
  let lastSpeed: string | undefined
  let lastEta: string | undefined

  ytdlp.stdout.on('data', (data: Buffer) => {
    const output = data.toString()
    const lines = output.split('\n')

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue

      // Check if this is the final filepath (from --print after_move:filepath)
      if (trimmed.startsWith('/') || trimmed.match(/^[A-Za-z]:\\/)) {
        if (trimmed.endsWith('.mp4') || trimmed.endsWith('.webm') || trimmed.endsWith('.mkv')) {
          finalFilePath = trimmed
          console.log('Final file path:', finalFilePath)
        }
      }

      // Parse progress lines: [download]  45.2% of 50.00MiB at 2.50MiB/s ETA 00:10
      const progressMatch = trimmed.match(/(\d+\.?\d*)%/)
      if (progressMatch) {
        const progress = Math.round(parseFloat(progressMatch[1]))
        
        const speedMatch = trimmed.match(/([\d.]+\s*[KMG]iB\/s)/)
        const etaMatch = trimmed.match(/ETA\s+([\d:]+)/)
        
        if (speedMatch) lastSpeed = speedMatch[1]
        if (etaMatch) lastEta = etaMatch[1]

        if (progress !== lastProgress || speedMatch || etaMatch) {
          lastProgress = progress
          updateJob(jobId, { progress })
          sendProgressUpdate({
            jobId,
            progress,
            speed: lastSpeed,
            eta: lastEta
          })
        }
      }
    }
  })

  ytdlp.stderr.on('data', (data: Buffer) => {
    const msg = data.toString()
    console.error(`yt-dlp stderr: ${msg}`)
    
    // Some progress info comes through stderr
    const progressMatch = msg.match(/(\d+\.?\d*)%/)
    if (progressMatch) {
      const progress = Math.round(parseFloat(progressMatch[1]))
      if (progress !== lastProgress && progress > lastProgress) {
        lastProgress = progress
        updateJob(jobId, { progress })
        sendProgressUpdate({ jobId, progress, speed: lastSpeed, eta: lastEta })
      }
    }
  })

  ytdlp.on('close', (code) => {
    activeDownloads.delete(jobId)

    if (code === 0) {
      // Try to find the file if we didn't capture it from stdout
      if (!finalFilePath) {
        finalFilePath = findDownloadedFile(downloadDir, jobId.slice(0, 8))
      }

      // Get file size
      let fileSize: number | null = null
      if (finalFilePath) {
        try {
          const stats = statSync(finalFilePath)
          fileSize = stats.size
        } catch (e) {
          console.error('Failed to get file stats:', e)
        }
      }

      // Download completed successfully
      updateJob(jobId, {
        status: 'completed',
        progress: 100,
        file_path: finalFilePath,
        file_size: fileSize,
        completed_at: new Date().toISOString()
      })
      sendProgressUpdate({ jobId, progress: 100 })
    } else {
      // Download failed - could be network error, allow retry
      updateJob(jobId, {
        status: 'error',
        error_message: `Download failed (code ${code}). Click retry to resume.`
      })
    }

    // Notify renderer that job list should be refreshed
    mainWindowRef?.webContents.send('job-updated', jobId)

    // Process next item in queue
    processQueue()
  })

  ytdlp.on('error', (error) => {
    activeDownloads.delete(jobId)
    updateJob(jobId, {
      status: 'error',
      error_message: error.message
    })
    mainWindowRef?.webContents.send('job-updated', jobId)
    
    // Process next item in queue
    processQueue()
  })
}

function findDownloadedFile(dir: string, jobIdPrefix: string): string | null {
  try {
    const files = readdirSync(dir)
    const match = files.find(
      (f) =>
        f.includes(`[${jobIdPrefix}]`) &&
        (f.endsWith('.mp4') || f.endsWith('.webm') || f.endsWith('.mkv'))
    )
    if (match) {
      return join(dir, match)
    }
  } catch (e) {
    console.error('Failed to search directory:', e)
  }
  return null
}

interface Metadata {
  title: string
  duration: number | null
}

async function fetchMetadata(url: string): Promise<Metadata | null> {
  return new Promise((resolve) => {
    const args = ['--dump-json', '--no-download', url]
    const ytdlp = spawn('yt-dlp', args)

    let output = ''

    ytdlp.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })

    ytdlp.on('close', (code) => {
      if (code === 0) {
        try {
          const data = JSON.parse(output)
          resolve({
            title: data.title || data.fulltitle || 'Unknown',
            duration: data.duration || null
          })
        } catch (e) {
          console.error('Failed to parse metadata:', e)
          resolve(null)
        }
      } else {
        resolve(null)
      }
    })

    ytdlp.on('error', () => {
      resolve(null)
    })

    setTimeout(() => {
      ytdlp.kill()
      resolve(null)
    }, 10000)
  })
}

function sendProgressUpdate(info: ProgressInfo): void {
  mainWindowRef?.webContents.send('download-progress', info)
}

export function cancelDownload(jobId: string): boolean {
  const process = activeDownloads.get(jobId)
  if (process) {
    process.kill('SIGTERM')
    activeDownloads.delete(jobId)
    updateJob(jobId, {
      status: 'error',
      error_message: 'Download cancelled by user'
    })
    
    // Process next item in queue
    processQueue()
    return true
  }
  
  // Also remove from queue if pending
  const queueIndex = downloadQueue.findIndex(q => q.jobId === jobId)
  if (queueIndex !== -1) {
    downloadQueue.splice(queueIndex, 1)
    updateJob(jobId, {
      status: 'error',
      error_message: 'Download cancelled by user'
    })
    return true
  }
  
  return false
}

// Retry/restart a failed or cancelled download
export async function retryDownload(jobId: string): Promise<boolean> {
  const job = getJob(jobId)
  if (!job) return false
  
  // Can only retry failed downloads
  if (job.status !== 'error') return false
  
  // Reset progress
  updateJob(jobId, { 
    status: 'pending', 
    progress: 0, 
    error_message: null 
  })
  mainWindowRef?.webContents.send('job-updated', jobId)
  
  // Queue or start the download
  if (activeDownloads.size < MAX_CONCURRENT_DOWNLOADS) {
    executeDownload(jobId, job.url)
  } else {
    downloadQueue.push({ jobId, url: job.url })
    console.log(`Queued retry: ${jobId}`)
  }
  
  return true
}

export function isDownloading(jobId: string): boolean {
  return activeDownloads.has(jobId)
}

export function getActiveCount(): number {
  return activeDownloads.size
}

export function getQueueLength(): number {
  return downloadQueue.length
}
