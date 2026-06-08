import { getRuntimeFlags } from "./runtime.js"
import type { OmniClientMessage, OmniServerEvent } from "./voiceTypes.js"

// Cap voice write queue to prevent unbounded message buffering during network delays.
const MAX_VOICE_WRITE_QUEUE = 100

export interface OmniWebSocketOptions {
  token: string
  onMessage: (event: OmniServerEvent) => void
  onOpen?: () => void
  onClose?: () => void
  onError?: (error: OmniClientError) => void
}

export interface OmniClientError {
  code: string
  message: string
}

interface VoiceStartResult {
  ok: boolean
  data?: { sessionId: string; conversationId: string }
  error?: { code: string; message: string }
}

interface VoiceSendResult {
  ok: boolean
  error?: { code: string; message: string }
}

export class OmniWebSocket {
  private options: OmniWebSocketOptions
  private sessionId: string | null = null
  private conversationId: string | null = null
  private connected = false
  private closed = false
  private writeLock = false
  private writeQueue: OmniClientMessage[] = []
  private reconnectAttempts = 0
  private maxReconnectAttempts = 3
  private reconnectDelay = 1000
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private outputHandler: ((event: OmniServerEvent) => void) | null = null

  constructor(options: OmniWebSocketOptions) {
    this.options = options
    this.outputHandler = (event: OmniServerEvent) => {
      if (event.type === "connected") {
        this.options.onOpen?.()
      } else if (event.type === "error") {
        this.options.onMessage(event)
      } else {
        this.options.onMessage(event)
      }
    }
  }

  private isElectron(): boolean {
    return getRuntimeFlags().isElectron
  }

  connect(): void {
    if (this.closed || this.connected || this.sessionId) {
      return
    }

    if (!this.isElectron() || !window.emux?.voice) {
      this.options.onError?.({
        code: "voice_not_available",
        message: "Voice is only available in the Electron app.",
      })
      return
    }

    void (async () => {
      try {
        const result = (await window.emux!.voice.start()) as VoiceStartResult

        if (!result.ok || !result.data) {
          this.options.onError?.({
            code: result.error?.code ?? "voice_start_failed",
            message: result.error?.message ?? "Voice session failed to start.",
          })
          return
        }

        this.sessionId = result.data.sessionId
        this.conversationId = result.data.conversationId
        this.connected = true
        this.reconnectAttempts = 0

        window.emux!.voice.onOutput(this.outputHandler as (message: unknown) => void)
        this.options.onOpen?.()
        this.flushQueue()
      } catch (err) {
        this.options.onError?.({
          code: "voice_start_error",
          message: err instanceof Error ? err.message : "Voice session failed to start.",
        })
      }
    })()
  }

  private flushQueue(): void {
    while (this.writeQueue.length > 0 && this.connected && !this.writeLock) {
      const msg = this.writeQueue.shift()
      if (msg) {
        this.send(msg)
      }
    }
  }

  send(message: OmniClientMessage): void {
    if (this.closed) {
      return
    }

    // Drop oldest if queue exceeds cap
    const dropOldest = () => {
      if (this.writeQueue.length >= MAX_VOICE_WRITE_QUEUE) {
        this.writeQueue.shift()
      }
    }

    if (this.writeLock) {
      dropOldest()
      this.writeQueue.push(message)
      return
    }

    if (!this.connected) {
      dropOldest()
      this.writeQueue.push(message)
      return
    }

    if (!window.emux?.voice) {
      this.options.onError?.({
        code: "voice_not_available",
        message: "Voice is only available in the Electron app.",
      })
      return
    }

    if (message.type === "audio_frame") {
      const pcmData = message.pcm16Base64
      let chunk: number[]
      try {
        const binary = atob(pcmData)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i)
        }
        chunk = Array.from(bytes)
      } catch {
        this.options.onError?.({
          code: "voice_audio_encode_failed",
          message: "Audio frame could not be encoded.",
        })
        return
      }

      this.writeLock = true
      void this.sendWithLock(() => window.emux!.voice.sendAudioChunk(chunk))
      return
    }

    if (message.type === "text_message") {
      this.writeLock = true
      void this.sendWithLock(() => window.emux!.voice.sendText(message.text))
      return
    }

    this.writeLock = true
    void this.sendWithLock(() =>
      window.emux!.voice.sendMessage(message as unknown as Record<string, unknown>),
    )
  }

  private async sendWithLock(sendFn: () => Promise<unknown>): Promise<void> {
    try {
      const result = (await sendFn()) as VoiceSendResult | undefined
      if (result && !result.ok) {
        this.options.onError?.({
          code: result.error?.code ?? "voice_send_failed",
          message: result.error?.message ?? "Voice message failed to send.",
        })
      }
    } catch (err) {
      this.options.onError?.({
        code: "voice_send_error",
        message: err instanceof Error ? err.message : "Voice message failed to send.",
      })
    } finally {
      this.writeLock = false
      if (this.writeQueue.length > 0) {
        this.flushQueue()
      }
    }
  }

  close(): void {
    this.closed = true
    this.writeQueue = []

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    if (this.outputHandler && window.emux?.voice) {
      window.emux.voice.offOutput(this.outputHandler as (message: unknown) => void)
    }

    if (this.sessionId && window.emux?.voice) {
      void (async () => {
        try {
          await window.emux!.voice.stop()
        } catch {
          void 0
        }
      })()
    }

    this.sessionId = null
    this.conversationId = null
    this.connected = false

    this.options.onClose?.()
  }

  isConnected(): boolean {
    return this.connected && !this.closed
  }

  getReconnectAttempts(): number {
    return this.reconnectAttempts
  }
}
