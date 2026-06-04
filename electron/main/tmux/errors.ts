import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const DEFAULT_BINARY_PATH = "tmux";
export const FIELD_SEPARATOR = "\x1f";
export const INTERNAL_TERMINAL_SESSION_PREFIX = "emux-terminal-";

export const SESSION_FORMAT = `#{session_id}${FIELD_SEPARATOR}#{session_name}${FIELD_SEPARATOR}#{session_attached}${FIELD_SEPARATOR}#{session_windows}`;
export const WINDOW_FORMAT = `#{window_id}${FIELD_SEPARATOR}#{window_name}${FIELD_SEPARATOR}#{window_index}${FIELD_SEPARATOR}#{window_active}${FIELD_SEPARATOR}#{window_panes}${FIELD_SEPARATOR}#{pane_id}${FIELD_SEPARATOR}#{pane_title}`;
export const PANE_FORMAT = `#{pane_id}${FIELD_SEPARATOR}#{pane_title}${FIELD_SEPARATOR}#{pane_index}${FIELD_SEPARATOR}#{pane_active}${FIELD_SEPARATOR}#{pane_width}${FIELD_SEPARATOR}#{pane_height}${FIELD_SEPARATOR}#{pane_left}${FIELD_SEPARATOR}#{pane_top}${FIELD_SEPARATOR}#{pane_dead}${FIELD_SEPARATOR}#{pane_input_off}${FIELD_SEPARATOR}#{pane_in_mode}${FIELD_SEPARATOR}#{alternate_on}${FIELD_SEPARATOR}#{pane_current_command}`;

export enum ErrorKind {
  NotFound = "not_found",
  BadRequest = "bad_request",
}

export type ErrorCode = "not_found" | "bad_request";

export class TmuxError extends Error {
  public readonly code: ErrorCode;
  public readonly kind: ErrorKind;

  constructor(
    message: string,
    kind: ErrorKind,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "TmuxError";
    this.kind = kind;
    this.code = kind === ErrorKind.NotFound ? "not_found" : "bad_request";
  }

  static tmuxNotFound(path: string, source: Error): TmuxError {
    return new TmuxError(
      `tmux binary ${path} not found: ${source.message}`,
      ErrorKind.NotFound,
      { path, source: source.message }
    );
  }

  static noSessions(): TmuxError {
    return new TmuxError("tmux has no sessions", ErrorKind.NotFound);
  }

  static targetNotFound(message: string): TmuxError {
    return new TmuxError(`tmux target not found: ${message}`, ErrorKind.NotFound, {
      message,
    });
  }

  static commandFailed(message: string): TmuxError {
    return new TmuxError(`tmux command failed: ${message}`, ErrorKind.BadRequest, {
      message,
    });
  }

  static invalidInput(field: string): TmuxError {
    return new TmuxError(`${field} cannot be empty`, ErrorKind.BadRequest, {
      field,
    });
  }

  static parse(message: string): TmuxError {
    return new TmuxError(message, ErrorKind.BadRequest, { message });
  }
}

export interface CommandRunner {
  run(program: string, args: readonly string[]): Promise<CommandOutput>;
}

export interface CommandOutput {
  stdout: string;
  stderr: string;
  code: number;
}

export class RealCommandRunner implements CommandRunner {
  async run(program: string, args: readonly string[]): Promise<CommandOutput> {
    try {
      const { stdout, stderr } = await execFileAsync(program, args, {
        env: {
          ...process.env,
          LANG: "en_US.UTF-8",
          LC_ALL: "en_US.UTF-8",
        },
      });
      return { stdout, stderr, code: 0 };
    } catch (err) {
      const error = err as NodeJS.ErrnoException;
      if (error.code === "ENOENT") {
        throw TmuxError.tmuxNotFound(program, new Error(error.message));
      }
      const stderr = (error as { stderr?: string }).stderr || error.message || "";
      const code = typeof error.code === "number" ? error.code : 1;
      return { stdout: "", stderr, code };
    }
  }
}

function isNoSessionsError(stderr: string): boolean {
  const text = stderr.trim().toLowerCase();
  return (
    text.length > 0 &&
    (text.includes("no sessions") ||
      text.includes("no server running") ||
      text.includes("failed to connect to server") ||
      text.includes("error connecting to"))
  );
}

function isTargetNotFoundError(stderr: string): boolean {
  const text = stderr.trim().toLowerCase();
  return (
    text.length > 0 &&
    (text.includes("can't find session") ||
      text.includes("can't find window") ||
      text.includes("can't find pane") ||
      text.includes("session not found") ||
      text.includes("window not found") ||
      text.includes("pane not found") ||
      text.includes("no such session"))
  );
}

export { isNoSessionsError, isTargetNotFoundError };