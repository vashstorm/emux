/**
 * IPC Error Model
 * Mirrors Electron backend error codes: unauthorized, not_found, bad_request, conflict
 */

export type IpcErrorCode =
  | "unauthorized"
  | "not_found"
  | "bad_request"
  | "conflict"
  | "internal_error"
  | "tmux_not_found"
  | "ssh_key_unreadable"
  | "ssh_unknown_host"
  | "terminal_closed"
  | "not_implemented";

export interface IpcErrorPayload {
  code: IpcErrorCode;
  message: string;
}

export interface IpcErrorResponse {
  error: IpcErrorPayload;
}

export class IpcError extends Error {
  readonly code: IpcErrorCode;
  readonly status: number;

  constructor(code: IpcErrorCode, message: string, status: number = 500) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = "IpcError";
  }
}

const ERROR_MESSAGES: Record<IpcErrorCode, string> = {
  unauthorized: "Authentication required",
  not_found: "Resource not found",
  bad_request: "Invalid request",
  conflict: "Configuration was modified externally",
  internal_error: "Internal server error",
  tmux_not_found: "tmux is not installed or not in PATH",
  ssh_key_unreadable: "SSH private key not found or unreadable",
  ssh_unknown_host: "Unknown SSH host - add it to known_hosts first",
  terminal_closed: "Terminal session closed",
  not_implemented: "This feature is not implemented",
};

export function getIpcErrorMessage(code: IpcErrorCode, fallbackMessage?: string): string {
  return ERROR_MESSAGES[code] ?? fallbackMessage ?? `Error: ${code}`;
}
