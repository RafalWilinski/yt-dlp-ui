import { useEffect, useState, useRef } from 'react'
import { Job } from '../../../preload/index.d'

interface VideoPlayerProps {
  job: Job | null
}

export default function VideoPlayer({ job }: VideoPlayerProps): React.JSX.Element {
  const [videoSrc, setVideoSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    setVideoSrc(null)
    setError(null)

    if (job?.status === 'completed' && job.file_path) {
      // Pass job ID to get the video URL
      window.api.file
        .getVideoPath(job.id)
        .then((src) => {
          if (src) {
            setVideoSrc(src)
          } else {
            setError('Video file not found')
          }
        })
        .catch(() => {
          setError('Failed to load video')
        })
    }
  }, [job])

  const handleOpenInFolder = (): void => {
    if (job?.file_path) {
      window.api.file.openInFolder(job.file_path)
    }
  }

  // No job selected
  if (!job) {
    return (
      <div className="video-player-empty">
        <div className="empty-icon">▶</div>
        <p>Select a video to play</p>
      </div>
    )
  }

  // Job is still downloading
  if (job.status === 'downloading') {
    return (
      <div className="video-player-downloading">
        <div className="downloading-animation">
          <div className="bar" />
          <div className="bar" />
          <div className="bar" />
        </div>
        <p className="title">{job.title || 'Downloading...'}</p>
        <p className="progress">{job.progress}% complete</p>
      </div>
    )
  }

  // Job has error
  if (job.status === 'error') {
    return (
      <div className="video-player-error">
        <div className="error-icon">⚠</div>
        <p>Download failed</p>
        <p className="error-message">{job.error_message}</p>
      </div>
    )
  }

  // Job is pending
  if (job.status === 'pending') {
    return (
      <div className="video-player-pending">
        <div className="pending-icon">⏳</div>
        <p>Download pending...</p>
      </div>
    )
  }

  // Error loading video
  if (error) {
    return (
      <div className="video-player-error">
        <div className="error-icon">⚠</div>
        <p>{error}</p>
      </div>
    )
  }

  // Loading video
  if (!videoSrc) {
    return (
      <div className="video-player-loading">
        <div className="loading-spinner large" />
        <p>Loading video...</p>
      </div>
    )
  }

  // Ready to play
  return (
    <div className="video-player">
      <div className="video-container">
        <video
          ref={videoRef}
          src={videoSrc}
          controls
          autoPlay={false}
          className="video-element"
        />
      </div>
      <div className="video-info">
        <h3 className="video-title">{job.title}</h3>
        <button className="open-folder-btn" onClick={handleOpenInFolder}>
          Open in Folder
        </button>
      </div>
    </div>
  )
}

