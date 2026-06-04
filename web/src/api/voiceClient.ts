import { getRuntimeFlags } from "./runtime.js"
import type { OmniClientMessage, OmniServerEvent } from "./voiceTypes.js"

export interface OmniWebSocketOptions {
  token: string
  onMessage: (event: OmniServerEvent) => void
  onOpen?: () => void
  onClose?: () => void
  onError?: (error: Event) => void
}

interface VoiceStartResult {
  ok: boolean
  data?: { sessionId: string; conversationId: string }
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
        this.options.onError?.(new Event("voice-error"))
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
      this.options.onError?.(new Event("voice-not-available"))
      return
    }

    void (async () => {
      try {
        const result = (await window.emux!.voice.start()) as VoiceStartResult

        if (!result.ok || !result.data) {
          this.options.onError?.(new Event("voice-start-failed"))
          return
        }

        this.sessionId = result.data.sessionId
        this.conversationId = result.data.conversationId
        this.connected = true
        this.reconnectAttempts = 0

        window.emux!.voice.onOutput(this.outputHandler as (message: unknown) => void)
        this.options.onOpen?.()
        this.flushQueue()
      } catch {
        this.options.onError?.(new Event("voice-start-error"))
      }
    })()
  }

  private flushQueue(): void {
    while (this.writeQueue.length > 0 && this.connected) {
      const msg = this.writeQueue.shift()
      if (msg) {
        this.send(msg)
      }
    }
    this.writeLock = false
  }

  send(message: OmniClientMessage): void {
    if (this.closed) {
      return
    }

    if (message.type === "stop_listening" || message.type === "stop_response") {
      this.close()
      return
    }

    if (this.writeLock) {
      this.writeQueue.push(message)
      return
    }

    if (!this.connected) {
      this.writeQueue.push(message)
      return
    }

    if (message.type === "audio_frame" && window.emux?.voice) {
      const pcmData = message.pcm16Base64
      const binary = atob(pcmData)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      const chunk = Array.from(bytes)

      this.writeLock = true
      void window.emux.voice.sendAudioChunk(chunk).then(() => {
        this.writeLock = false
        if (this.writeQueue.length > 0) {
          this.flushQueue()
        }
      })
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
