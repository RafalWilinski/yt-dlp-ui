import { useState } from 'react'

interface NewJobProps {
  onCreateJob: (url: string) => void
  isLoading: boolean
}

export default function NewJob({ onCreateJob, isLoading }: NewJobProps): React.JSX.Element {
  const [url, setUrl] = useState('')

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmedUrl = url.trim()
    if (trimmedUrl && !isLoading) {
      onCreateJob(trimmedUrl)
      setUrl('')
    }
  }

  const isValidUrl = (urlString: string): boolean => {
    try {
      const parsed = new URL(urlString)
      return (
        parsed.hostname.includes('youtube.com') ||
        parsed.hostname.includes('youtu.be') ||
        parsed.hostname.includes('vimeo.com') ||
        parsed.hostname.includes('twitter.com') ||
        parsed.hostname.includes('x.com') ||
        parsed.hostname.includes('twitch.tv')
      )
    } catch {
      return false
    }
  }

  const urlValid = url.trim() === '' || isValidUrl(url)

  return (
    <form className="new-job-form" onSubmit={handleSubmit}>
      <div className="input-wrapper">
        <input
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste video URL here..."
          className={`url-input ${!urlValid ? 'invalid' : ''}`}
          disabled={isLoading}
        />
        {!urlValid && <span className="url-hint">Enter a valid video URL</span>}
      </div>
      <button
        type="submit"
        className="download-btn"
        disabled={!url.trim() || isLoading || !urlValid}
      >
        {isLoading ? (
          <span className="loading-spinner" />
        ) : (
          <>
            <span className="btn-icon">↓</span>
            Download
          </>
        )}
      </button>
    </form>
  )
}

