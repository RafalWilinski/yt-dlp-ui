import { useEffect, useState, useCallback } from 'react'
import { Job, ProgressInfo } from '../../preload/index.d'
import JobList from './components/JobList'
import NewJob from './components/NewJob'
import VideoPlayer from './components/VideoPlayer'
import Settings from './components/Settings'

// Extended job info with live download stats
interface JobWithStats extends Job {
  speed?: string
  eta?: string
}

function App(): React.JSX.Element {
  const [jobs, setJobs] = useState<JobWithStats[]>([])
  const [selectedJob, setSelectedJob] = useState<Job | null>(null)
  const [downloadDirectory, setDownloadDirectory] = useState<string>('')
  const [isCreatingJob, setIsCreatingJob] = useState(false)

  // Load jobs and settings on mount
  useEffect(() => {
    const loadData = async (): Promise<void> => {
      const [jobsData, settings] = await Promise.all([
        window.api.jobs.getAll(),
        window.api.settings.get()
      ])
      setJobs(jobsData)
      setDownloadDirectory(settings.downloadDirectory)
    }
    loadData()
  }, [])

  // Subscribe to progress updates
  useEffect(() => {
    const unsubProgress = window.api.on.downloadProgress((info: ProgressInfo) => {
      setJobs((prev) =>
        prev.map((job) =>
          job.id === info.jobId
            ? { 
                ...job, 
                progress: info.progress, 
                status: 'downloading',
                speed: info.speed,
                eta: info.eta
              }
            : job
        )
      )
      // Update selected job if it's the one being updated
      setSelectedJob((prev) =>
        prev?.id === info.jobId 
          ? { ...prev, progress: info.progress, status: 'downloading' } 
          : prev
      )
    })

    const unsubJobUpdated = window.api.on.jobUpdated(async (jobId: string) => {
      // Refresh the job from database
      const updatedJob = await window.api.jobs.get(jobId)
      if (updatedJob) {
        setJobs((prev) => prev.map((job) => (job.id === jobId ? { ...updatedJob } : job)))
        setSelectedJob((prev) => (prev?.id === jobId ? updatedJob : prev))
      }
    })

    return () => {
      unsubProgress()
      unsubJobUpdated()
    }
  }, [])

  const handleCreateJob = useCallback(async (url: string) => {
    setIsCreatingJob(true)
    try {
      const newJob = await window.api.jobs.create(url)
      setJobs((prev) => [newJob, ...prev])
      setSelectedJob(newJob)
    } catch (error) {
      console.error('Failed to create job:', error)
    } finally {
      setIsCreatingJob(false)
    }
  }, [])

  const handleDeleteJob = useCallback(
    async (jobId: string) => {
      await window.api.jobs.delete(jobId)
      setJobs((prev) => prev.filter((job) => job.id !== jobId))
      if (selectedJob?.id === jobId) {
        setSelectedJob(null)
      }
    },
    [selectedJob]
  )

  const handleRetryJob = useCallback(async (jobId: string) => {
    await window.api.jobs.retry(jobId)
  }, [])

  const handleChangeDirectory = useCallback(async () => {
    const newDir = await window.api.settings.setDownloadDirectory()
    if (newDir) {
      setDownloadDirectory(newDir)
    }
  }, [])

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>yt-dlp UI</h1>
        </div>

        <div className="sidebar-new-job">
          <NewJob onCreateJob={handleCreateJob} isLoading={isCreatingJob} />
        </div>

        <JobList
          jobs={jobs}
          selectedJobId={selectedJob?.id ?? null}
          onSelectJob={setSelectedJob}
          onDeleteJob={handleDeleteJob}
          onRetryJob={handleRetryJob}
        />

        <div className="sidebar-footer">
          <Settings
            downloadDirectory={downloadDirectory}
            onChangeDirectory={handleChangeDirectory}
          />
        </div>
      </aside>

      <main className="player-panel">
        <VideoPlayer job={selectedJob} />
      </main>
    </div>
  )
}

export default App
