import Database from 'better-sqlite3'
import * as pty from 'node-pty'

/**
 * Smoke test for better-sqlite3 native module.
 * Opens an in-memory database, creates a table, inserts a row,
 * reads it back via a prepared statement, and closes the database.
 */
export function smokeSqlite(): { success: boolean; value: string; error?: string } {
  let db: Database.Database | undefined
  try {
    db = new Database(':memory:')

    db.exec('CREATE TABLE smoke_test (id INTEGER PRIMARY KEY, msg TEXT NOT NULL)')
    db.exec("INSERT INTO smoke_test (msg) VALUES ('EMUX_NATIVE_OK')")

    const row = db.prepare('SELECT msg FROM smoke_test WHERE id = ?').get(1) as
      | { msg: string }
      | undefined

    if (!row) {
      return { success: false, value: '', error: 'No row found in smoke_test table' }
    }

    return { success: true, value: row.msg }
  } catch (err) {
    return { success: false, value: '', error: String(err) }
  } finally {
    db?.close()
  }
}

/**
 * Smoke test for node-pty native module.
 * Spawns a PTY running `echo "EMUX_NATIVE_OK"`, captures output,
 * and resolves when the process exits.
 */
export function smokePty(): Promise<{
  success: boolean
  output: string
  exitCode: number | null
  error?: string
}> {
  return new Promise((resolve) => {
    let output = ''

    try {
      const ptyProcess = pty.spawn('echo', ['EMUX_NATIVE_OK'], {
        name: 'xterm-256color',
        cols: 80,
        rows: 24,
        cwd: process.env.HOME,
        env: process.env as Record<string, string>,
      })

      ptyProcess.onData((data: string) => {
        output += data
      })

      ptyProcess.onExit(({ exitCode }) => {
        resolve({
          success: output.includes('EMUX_NATIVE_OK'),
          output: output.trim(),
          exitCode,
        })
      })
    } catch (err) {
      resolve({ success: false, output: '', exitCode: null, error: String(err) })
    }
  })
}
