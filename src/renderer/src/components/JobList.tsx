import { Job } from '../../../preload/index.d'

interface JobWithStats extends Job {
  speed?: string
  eta?: string
}

interface JobListProps {
  jobs: JobWithStats[]
  selectedJobId: string | null
  onSelectJob: (job: Job) => void
  onDeleteJob: (jobId: string) => void
  onRetryJob: (jobId: string) => void
}

function formatFileSize(bytes: number | null): string {
  if (bytes === null) return '—'
  const mb = bytes / (1024 * 1024)
  if (mb < 1) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`
  }
  return `${mb.toFixed(1)} MB`
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—'
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

function getStatusBadge(job: JobWithStats): React.ReactNode {
  const statusClasses: Record<Job['status'], string> = {
    pending: 'status-badge pending',
    downloading: 'status-badge downloading',
    completed: 'status-badge completed',
    error: 'status-badge error'
  }

  const statusLabels: Record<Job['status'], string> = {
    pending: 'Queued',
    downloading: `${job.progress}%`,
    completed: 'Done',
    error: 'Failed'
  }

  return <span className={statusClasses[job.status]}>{statusLabels[job.status]}</span>
}

export default function JobList({
  jobs,
  selectedJobId,
  onSelectJob,
  onDeleteJob,
  onRetryJob
}: JobListProps): React.JSX.Element {
  if (jobs.length === 0) {
    return (
      <div className="job-list-empty">
        <p>No downloads yet</p>
        <p className="hint">Paste a YouTube URL to get started</p>
      </div>
    )
  }

  return (
    <div className="job-list">
      {jobs.map((job) => (
        <div
          key={job.id}
          className={`job-item ${selectedJobId === job.id ? 'selected' : ''}`}
          onClick={() => onSelectJob(job)}
        >
          <div className="job-header">
            <span className="job-title" title={job.title || job.url}>
              {job.title || 'Loading...'}
            </span>
            {getStatusBadge(job)}
          </div>

          {job.status === 'downloading' && (
            <>
              <div className="job-progress-bar">
                <div className="job-progress-fill" style={{ width: `${job.progress}%` }} />
              </div>
              {(job.speed || job.eta) && (
                <div className="job-speed">
                  {job.speed && <span className="speed">{job.speed}</span>}
                  {job.eta && <span className="eta">ETA {job.eta}</span>}
                </div>
              )}
            </>
          )}

          <div className="job-meta">
            <span className="job-size">{formatFileSize(job.file_size)}</span>
            <span className="job-duration">{formatDuration(job.duration)}</span>
          </div>

          {job.status === 'error' && (
            <div className="job-error-section">
              <div className="job-error" title={job.error_message || undefined}>
                {job.error_message}
              </div>
              <button
                className="job-retry-btn"
                onClick={(e) => {
                  e.stopPropagation()
                  onRetryJob(job.id)
                }}
                title="Retry download"
              >
                ↻ Retry
              </button>
            </div>
          )}

          <button
            className="job-delete-btn"
            onClick={(e) => {
              e.stopPropagation()
              onDeleteJob(job.id)
            }}
            title="Delete"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
