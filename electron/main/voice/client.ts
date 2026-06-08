/**
 * DashScope WebSocket Client
 * Handles WebSocket connections to DashScope API for voice interactions
 */

import EventEmitter from "events";
import log from "electron-log/main";
import WebSocket from "ws";

export interface DashScopeConfig {
  apiKey: string;
  endpoint: string;
  model: string;
  voice?: string | null;
  vadEnabled?: boolean;
  vadThreshold?: number;
  instructions?: string;
  tools?: DashScopeTool[];
}

export interface DashScopeMessage {
  type: string;
  [key: string]: unknown;
}

export interface DashScopeTool {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

export interface DashScopeAudioChunk {
  type: "audio";
  data: Uint8Array | string;
  transcript?: string;
}

export type DashScopeEventType =
  | "open"
  | "close"
  | "error"
  | "audio"
  | "transcript"
  | "message";

export class DashScopeClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: DashScopeConfig | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private reconnectDelayMs = 1000;
  private isConnected = false;
  private isIntentionalClose = false;
  private messageQueue: DashScopeMessage[] = [];
  private isConnecting = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosed = false;

  constructor() {
    super();
  }

  private formatHandshakeError(errorMessage: string, url: string): string {
    return [
      "DashScope connection failed before it was established.",
      "Check the DashScope API key and endpoint region in AI Assistant settings.",
      `Details: ${errorMessage}`,
      `URL: ${url}`,
    ].join(" ");
  }

  private emitError(error: Error): void {
    if (this.listenerCount("error") > 0) {
      this.emit("error", error);
    } else {
      log.error(`[DashScopeClient] ${error.message}`);
    }
  }

  async connect(config: DashScopeConfig): Promise<void> {
    if (this.isClosed) {
      this.isClosed = false;
    }
    if (this.isConnected || this.isConnecting) {
      return;
    }

    this.config = config;
    this.isIntentionalClose = false;
    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      try {
        const url = this.buildWebSocketUrl(config);
        this.ws = new WebSocket(url, {
          headers: {
            Authorization: `Bearer ${config.apiKey.trim()}`,
          },
        });

        this.ws.binaryType = "arraybuffer";

        this.ws.onopen = () => {
          this.isConnecting = false;
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.sendSessionUpdate(config);
          this.flushMessageQueue();
          this.emit("open");
          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleMessage(event.data);
        };

        this.ws.onerror = (event) => {
          this.isConnecting = false;
          const errorMessage = (event as unknown as { message?: string }).message || "Unknown WebSocket error";
          if (!this.isConnected) {
            this.isIntentionalClose = true;
          }
          const error = new Error(this.formatHandshakeError(errorMessage, url));
          log.error(`[DashScopeClient] WebSocket error details: ${errorMessage}, URL: ${url}. Check Authorization header and endpoint region.`);
          this.emitError(error);
          reject(error);
        };

        this.ws.onclose = (event) => {
          this.isConnecting = false;
          this.isConnected = false;
          this.emit("close", event);

          if (!this.isIntentionalClose && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.attemptReconnect();
          }
        };
      } catch (err) {
        this.isConnecting = false;
        reject(err);
      }
    });
  }

  private buildWebSocketUrl(config: DashScopeConfig): string {
    const endpoint = config.endpoint.replace(/^http/, "wss");
    const url = new URL(endpoint);
    url.searchParams.set("model", config.model);
    return url.toString();
  }

  private sendSessionUpdate(config: DashScopeConfig): void {
    const sessionUpdate: DashScopeMessage = {
      type: "session.update",
      session: {
        modalities: ["text", "audio"],
        voice: config.voice || "Cherry",
        input_audio_format: "pcm",
        output_audio_format: "pcm",
        input_audio_transcription: {
          model: "gummy-realtime-v1",
        },
        turn_detection: config.vadEnabled
          ? {
              type: "server_vad",
              threshold: config.vadThreshold ?? 0.5,
              silence_duration_ms: 800,
            }
          : null,
      },
    };
    const session = sessionUpdate.session as Record<string, unknown>;
    if (config.instructions?.trim()) {
      session.instructions = config.instructions.trim();
    }
    if (config.tools && config.tools.length > 0) {
      session.tools = config.tools;
    }
    this.send(sessionUpdate);
  }

  send(message: DashScopeMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.messageQueue.push(message);
      return;
    }

    try {
      this.ws.send(JSON.stringify(message));
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emitError(error);
    }
  }

  sendAudio(audioData: Uint8Array): void {
    if (!this.isConnected) {
      throw new Error("WebSocket not connected");
    }

    const message: DashScopeMessage = {
      type: "input_audio_buffer.append",
      audio: Buffer.from(audioData).toString("base64"),
    };
    this.send(message);
  }

  sendText(text: string): void {
    if (!this.isConnected) {
      throw new Error("WebSocket not connected");
    }

    this.send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text,
          },
        ],
      },
    });
    this.createResponse();
  }

  commitAudioBuffer(): void {
    this.send({ type: "input_audio_buffer.commit" });
  }

  createResponse(): void {
    this.send({ type: "response.create" });
  }

  cancelResponse(): void {
    this.send({ type: "response.cancel" });
  }

  private handleMessage(data: WebSocket.RawData | ArrayBuffer | string): void {
    try {
      let parsed: DashScopeMessage;

      if (data instanceof ArrayBuffer) {
        const uint8Array = new Uint8Array(data);
        const base64 = this.arrayBufferToBase64(uint8Array);
        this.emit("audio", { type: "audio", data: base64 } as DashScopeAudioChunk);
        return;
      }

      if (ArrayBuffer.isView(data)) {
        data = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
      } else if (Array.isArray(data)) {
        data = Buffer.concat(data).toString("utf8");
      }

      parsed = JSON.parse(data);

      if (parsed.type === "audio") {
        const audioData = parsed.data as number[];
        const uint8Array = new Uint8Array(audioData);
        this.emit("audio", {
          type: "audio",
          data: this.arrayBufferToBase64(uint8Array),
        } as DashScopeAudioChunk);
      } else if (parsed.type === "transcript" || parsed.type === "text") {
        this.emit("transcript", {
          type: "transcript",
          text: parsed.text || parsed.content,
        });
      } else if (parsed.type === "error") {
        this.emitError(new Error(parsed.message as string || "Unknown error"));
      }

      this.emit("message", parsed);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.emitError(error);
    }
  }

  private arrayBufferToBase64(buffer: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < buffer.byteLength; i++) {
      binary += String.fromCharCode(buffer[i]!);
    }
    return btoa(binary);
  }

  private flushMessageQueue(): void {
    while (this.messageQueue.length > 0) {
      const message = this.messageQueue.shift();
      if (message) {
        this.send(message);
      }
    }
  }

  private attemptReconnect(): void {
    this.reconnectAttempts++;
    const delay = this.reconnectDelayMs * Math.pow(2, this.reconnectAttempts - 1);

    this.reconnectTimer = setTimeout(() => {
      if (this.config && !this.isIntentionalClose && !this.isClosed) {
        this.connect(this.config).catch((err) => {
          const error = err instanceof Error ? err : new Error(String(err));
          this.emitError(error);
        });
      }
    }, delay);
  }

  close(): void {
    if (this.isClosed) {
      return;
    }
    this.isClosed = true;
    this.isIntentionalClose = true;
    this.reconnectAttempts = this.maxReconnectAttempts;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.isConnected = false;
    this.isConnecting = false;
    this.messageQueue = [];
    this.removeAllListeners();
  }

  get readyState(): number {
    if (!this.ws) return 3;
    return this.ws.readyState ?? 3;
  }

  get connected(): boolean {
    return this.isConnected;
  }
}
