interface SettingsProps {
  downloadDirectory: string
  onChangeDirectory: () => void
}

export default function Settings({
  downloadDirectory,
  onChangeDirectory
}: SettingsProps): React.JSX.Element {
  return (
    <div className="settings">
      <div className="setting-item">
        <label>Download folder</label>
        <div className="setting-value">
          <span className="directory-path" title={downloadDirectory}>
            {downloadDirectory}
          </span>
          <button className="change-dir-btn" onClick={onChangeDirectory}>
            Change
          </button>
        </div>
      </div>
    </div>
  )
}

