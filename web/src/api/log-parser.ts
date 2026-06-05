export interface ParsedLog {
  raw: string
  timestamp?: string
  level?: "ERROR" | "WARN" | "INFO" | "DEBUG" | "TRACE"
  target?: string
  message: string
  isParsed: boolean
}

export interface LogGroup {
  /** The primary (parsed) log line */
  head: ParsedLog
  /** Subsequent unparsed continuation lines (e.g. stack frames) */
  continuations: ParsedLog[]
  /** Original index of the head line in the raw lines array */
  originalIndex: number
}

export function parseLogLine(line: string): ParsedLog {
  const trimmed = line.trim()
  if (!trimmed) {
    return { raw: line, message: line, isParsed: false }
  }

  // 1. Tracing style with target: e.g. 2026-05-31T06:46:12.345678Z ERROR emux_server: message
  const tracingWithTargetMatch = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s+([a-zA-Z0-9_::\-]+):\s+(.*)$/i,
  )
  if (tracingWithTargetMatch && tracingWithTargetMatch[1] && tracingWithTargetMatch[2] && tracingWithTargetMatch[3] && tracingWithTargetMatch[4]) {
    return {
      raw: line,
      timestamp: tracingWithTargetMatch[1],
      level: tracingWithTargetMatch[2].toUpperCase() as ParsedLog["level"],
      target: tracingWithTargetMatch[3],
      message: tracingWithTargetMatch[4],
      isParsed: true,
    }
  }

  // 2. Tracing style without target: e.g. 2026-06-04T06:00:09.958865Z  INFO message
  const tracingWithoutTargetMatch = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s+(.*)$/i,
  )
  if (tracingWithoutTargetMatch && tracingWithoutTargetMatch[1] && tracingWithoutTargetMatch[2] && tracingWithoutTargetMatch[3]) {
    return {
      raw: line,
      timestamp: tracingWithoutTargetMatch[1],
      level: tracingWithoutTargetMatch[2].toUpperCase() as ParsedLog["level"],
      message: tracingWithoutTargetMatch[3],
      isParsed: true,
    }
  }

  // 3. Electron-log format: e.g. [2026-06-05 14:14:42.123] [info] message
  const electronLogMatch = trimmed.match(
    /^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d+)\]\s+\[(error|warn|info|debug|verbose|silly|trace)\]\s+(.*)$/i,
  )
  if (electronLogMatch && electronLogMatch[1] && electronLogMatch[2] && electronLogMatch[3]) {
    const rawLevel = electronLogMatch[2].toUpperCase()
    const level: ParsedLog["level"] =
      rawLevel === "VERBOSE" || rawLevel === "SILLY"
        ? "DEBUG"
        : (rawLevel as ParsedLog["level"])

    return {
      raw: line,
      timestamp: electronLogMatch[1],
      level,
      message: electronLogMatch[3],
      isParsed: true,
    }
  }

  // 4. Simple prefix format: e.g. [ERROR] message or ERROR message
  const simpleMatch = trimmed.match(/^\[?(ERROR|WARN|INFO|DEBUG|TRACE)\]?\s+(.*)$/i)
  if (simpleMatch && simpleMatch[1] && simpleMatch[2]) {
    return {
      raw: line,
      level: simpleMatch[1].toUpperCase() as ParsedLog["level"],
      message: simpleMatch[2],
      isParsed: true,
    }
  }

  return {
    raw: line,
    message: line,
    isParsed: false,
  }
}

export function filterErrorLines(lines: string[]): string[] {
  let lastSeenLevel: ParsedLog["level"] | undefined = undefined
  return lines.filter((line) => {
    const parsed = parseLogLine(line)
    if (parsed.level) {
      lastSeenLevel = parsed.level
      return parsed.level === "ERROR"
    }
    // If it's unparsed, include it only if it follows an ERROR line
    return lastSeenLevel === "ERROR"
  })
}

/**
 * Groups raw log lines into logical entries.
 * Each parsed line starts a new group; immediately following unparsed lines
 * (e.g. stack frames) are attached to that group as continuations.
 */
export function groupLogLines(lines: string[]): LogGroup[] {
  const groups: LogGroup[] = []
  let current: LogGroup | null = null

  lines.forEach((line, idx) => {
    const parsed = parseLogLine(line)
    if (parsed.isParsed) {
      // Start a new group for every parsed (header) line
      current = { head: parsed, continuations: [], originalIndex: idx }
      groups.push(current)
    } else {
      if (current !== null) {
        // Attach unparsed lines (stack frames, continuation text) to the last group
        current.continuations.push(parsed)
      } else {
        // Orphan unparsed line before any parsed line — emit as its own group
        groups.push({ head: parsed, continuations: [], originalIndex: idx })
      }
    }
  })

  return groups
}
