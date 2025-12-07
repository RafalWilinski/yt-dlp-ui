import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { v4 as uuidv4 } from 'uuid'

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

let db: Database.Database | null = null

export function initDatabase(): void {
  const dbPath = join(app.getPath('userData'), 'ytdlp.db')
  db = new Database(dbPath)

  // Create jobs table
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      title TEXT,
      status TEXT DEFAULT 'pending',
      file_path TEXT,
      file_size INTEGER,
      duration INTEGER,
      progress INTEGER DEFAULT 0,
      created_at TEXT,
      completed_at TEXT,
      error_message TEXT
    );
  `)

  // Create settings table
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `)

  // Set default download directory if not exists
  const downloadDir = getSetting('downloadDirectory')
  if (!downloadDir) {
    setSetting('downloadDirectory', app.getPath('downloads'))
  }
}

export function getDatabase(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized')
  }
  return db
}

// Job operations
export function createJob(url: string): Job {
  const db = getDatabase()
  const id = uuidv4()
  const created_at = new Date().toISOString()

  const stmt = db.prepare(`
    INSERT INTO jobs (id, url, status, progress, created_at)
    VALUES (?, ?, 'pending', 0, ?)
  `)
  stmt.run(id, url, created_at)

  return {
    id,
    url,
    title: null,
    status: 'pending',
    file_path: null,
    file_size: null,
    duration: null,
    progress: 0,
    created_at,
    completed_at: null,
    error_message: null
  }
}

export function getAllJobs(): Job[] {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM jobs ORDER BY created_at DESC')
  return stmt.all() as Job[]
}

export function getJob(id: string): Job | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT * FROM jobs WHERE id = ?')
  return (stmt.get(id) as Job) || null
}

export function updateJob(id: string, updates: Partial<Job>): void {
  const db = getDatabase()
  const fields: string[] = []
  const values: unknown[] = []

  for (const [key, value] of Object.entries(updates)) {
    if (key !== 'id') {
      fields.push(`${key} = ?`)
      values.push(value)
    }
  }

  if (fields.length === 0) return

  values.push(id)
  const stmt = db.prepare(`UPDATE jobs SET ${fields.join(', ')} WHERE id = ?`)
  stmt.run(...values)
}

export function deleteJob(id: string): void {
  const db = getDatabase()
  const stmt = db.prepare('DELETE FROM jobs WHERE id = ?')
  stmt.run(id)
}

// Settings operations
export function getSetting(key: string): string | null {
  const db = getDatabase()
  const stmt = db.prepare('SELECT value FROM settings WHERE key = ?')
  const row = stmt.get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function setSetting(key: string, value: string): void {
  const db = getDatabase()
  const stmt = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `)
  stmt.run(key, value)
}

export function getAllSettings(): Settings {
  return {
    downloadDirectory: getSetting('downloadDirectory') || app.getPath('downloads')
  }
}

