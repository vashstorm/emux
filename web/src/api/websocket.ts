import { getRuntimeFlags } from "./runtime.js"

export type ClientMessage =
  | { type: "input"; data: string }
  | { type: "resize"; cols: number; rows: number }
  | { type: "close" }

export type ServerMessage =
  | { type: "output"; data: string; sessionId?: string }
  | { type: "status"; status: string; sessionId?: string }
  | { type: "error"; error: { code: string; message: string }; sessionId?: string }
  | { type: "close"; sessionId?: string }

export interface TerminalIpcClientOptions {
  targetName: string
  session: string
  window?: string
  pane?: string
  rows?: number
  cols?: number
  token: string
  onMessage: (message: ServerMessage) => void
  onOpen?: () => void
  onClose?: () => void
  onError?: (error: { event: unknown; target: string; readyState: number }) => void
}

export type TerminalWebSocketOptions = TerminalIpcClientOptions

interface TerminalAttachResult {
  ok: boolean
  data?: { sessionId: string; target: string }
  error?: { code: string; message: string }
}

export class TerminalIpcClient {
  private options: TerminalIpcClientOptions
  private sessionId: string | null = null
  private connected = false
  private closed = false
  private outputHandler: ((message: ServerMessage) => void) | null = null
  private pendingMessages: ServerMessage[] = []

  constructor(options: TerminalIpcClientOptions) {
    this.options = options
    this.outputHandler = (message: ServerMessage) => {
      if (message.sessionId && !this.sessionId) {
        this.pendingMessages.push(message)
        return
      }
      if (!this.isMessageForCurrentSession(message)) {
        return
      }
      this.handleMessage(message)
    }
  }

  private handleMessage(message: ServerMessage): void {
    if (message.type === "close") {
      this.handleClose()
    } else {
      this.options.onMessage(message)
    }
  }

  private isElectron(): boolean {
    return getRuntimeFlags().isElectron
  }

  private constructTarget(): string {
    const { session, window: windowId, pane } = this.options
    if (pane) {
      if (windowId) return `${session}:${windowId}.${pane}`
      return `${session}.${pane}`
    }
    if (windowId) return `${session}:${windowId}`
    return `session:${session}`
  }

  private isMessageForCurrentSession(message: ServerMessage): boolean {
    if (!message.sessionId || !this.sessionId) {
      return true
    }
    return message.sessionId === this.sessionId
  }

  connect(): void {
    if (this.closed || this.connected || this.sessionId) {
      return
    }

    if (!this.isElectron() || !window.emux?.terminal) {
      this.options.onError?.({
        event: null,
        target: "ipc",
        readyState: -1,
      })
      return
    }

    const { targetName, rows, cols } = this.options
    const target = this.constructTarget()

    window.emux.terminal.onOutput(this.outputHandler as (message: unknown) => void)

    void (async () => {
      try {
        const result = (await window.emux!.terminal.attach(
          targetName,
          target,
          cols,
          rows,
        )) as TerminalAttachResult

        if (!result.ok || !result.data) {
          window.emux?.terminal.offOutput(this.outputHandler as (message: unknown) => void)
          if (this.closed) {
            return
          }
          this.options.onError?.({
            event: result.error ?? { code: "unknown", message: "Failed to attach" },
            target: "ipc",
            readyState: -1,
          })
          return
        }

        if (this.closed) {
          try {
            await window.emux!.terminal.close(result.data.sessionId)
          } catch {
            void 0
          }
          return
        }

        this.sessionId = result.data.sessionId
        this.connected = true

        this.options.onOpen?.()
        this.flushPendingMessages()
      } catch (err) {
        window.emux?.terminal.offOutput(this.outputHandler as (message: unknown) => void)
        if (this.closed) {
          return
        }
        this.options.onError?.({
          event: err,
          target: "ipc",
          readyState: -1,
        })
      }
    })()
  }

  send(message: ClientMessage): void {
    if (this.closed || !this.sessionId) {
      return
    }

    if (message.type === "close") {
      this.close()
      return
    }

    if (!window.emux?.terminal) {
      return
    }

    void (async () => {
      try {
        if (message.type === "input") {
          await window.emux!.terminal.input(this.sessionId!, message.data)
        } else if (message.type === "resize") {
          await window.emux!.terminal.resize(this.sessionId!, message.cols, message.rows)
        }
      } catch {
        void 0
      }
    })()
  }

  disconnect(): void {
    this.close()
  }

  close(): void {
    if (this.closed) {
      return
    }

    this.closed = true
    this.connected = false

    if (this.outputHandler && window.emux?.terminal) {
      window.emux.terminal.offOutput(this.outputHandler as (message: unknown) => void)
    }

    if (this.sessionId && window.emux?.terminal) {
      void (async () => {
        try {
          await window.emux!.terminal.close(this.sessionId!)
        } catch {
          void 0
        }
      })()
    }

    this.sessionId = null
    this.pendingMessages = []
  }

  private handleClose(): void {
    if (!this.closed) {
      this.closed = true
      this.connected = false
      if (this.outputHandler && window.emux?.terminal) {
        window.emux.terminal.offOutput(this.outputHandler as (message: unknown) => void)
      }
      this.options.onClose?.()
    }
    this.pendingMessages = []
  }

  private flushPendingMessages(): void {
    const pendingMessages = this.pendingMessages.splice(0)
    for (const message of pendingMessages) {
      if (this.isMessageForCurrentSession(message)) {
        this.handleMessage(message)
      }
    }
  }

  isConnected(): boolean {
    return this.connected && !this.closed
  }
}

export const TerminalWebSocket = TerminalIpcClient
