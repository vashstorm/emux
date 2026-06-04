import { describe, test, expect } from 'vitest'
import { smokeSqlite, smokePty } from './native-smoke'

describe('native-smoke', () => {
  describe('smokeSqlite', () => {
    test('opens :memory: DB, creates table, inserts, reads via prepared statement, closes', () => {
      const result = smokeSqlite()

      expect(result.success).toBe(true)
      expect(result.value).toBe('EMUX_NATIVE_OK')
      expect(result.error).toBeUndefined()
    })
  })

  describe('smokePty', () => {
    test('spawns echo, captures output containing EMUX_NATIVE_OK, exits cleanly', async () => {
      const result = await smokePty()

      expect(result.success).toBe(true)
      expect(result.output).toContain('EMUX_NATIVE_OK')
      expect(result.exitCode).toBe(0)
      expect(result.error).toBeUndefined()
    })
  })
})
