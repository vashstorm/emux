/**
 * DashScope WebSocket Client
 * Handles WebSocket connections to DashScope API for voice interactions
 */

import EventEmitter from "events";

export interface DashScopeConfig {
  apiKey: string;
  endpoint: string;
  model: string;
}

export interface DashScopeMessage {
  type: string;
  [key: string]: unknown;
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

  constructor() {
    super();
  }

  async connect(config: DashScopeConfig): Promise<void> {
    if (this.isConnected || this.isConnecting) {
      return;
    }

    this.config = config;
    this.isIntentionalClose = false;
    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      try {
        const url = this.buildWebSocketUrl(config);
        this.ws = new WebSocket(url, [
          "AliYun-Streaming-1.0",
          "AliYun-Streaming-2.0",
        ]);

        this.ws.binaryType = "arraybuffer";

        this.ws.onopen = () => {
          this.isConnecting = false;
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.sendAuthMessage(config.apiKey);
          this.flushMessageQueue();
          this.emit("open");
          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleMessage(event.data);
        };

        this.ws.onerror = (event) => {
          this.isConnecting = false;
          const error = new Error("WebSocket error");
          this.emit("error", error);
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

  private sendAuthMessage(apiKey: string): void {
    const authMessage: DashScopeMessage = {
      type: "auth",
      token: apiKey,
    };
    this.send(authMessage);
  }

  send(message: DashScopeMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.messageQueue.push(message);
      return;
    }

    try {
      this.ws.send(JSON.stringify(message));
    } catch (err) {
      this.emit("error", err);
    }
  }

  sendAudio(audioData: Uint8Array): void {
    if (!this.isConnected) {
      throw new Error("WebSocket not connected");
    }

    const message: DashScopeMessage = {
      type: "audio",
      data: Array.from(audioData),
    };
    this.send(message);
  }

  sendText(text: string): void {
    if (!this.isConnected) {
      throw new Error("WebSocket not connected");
    }

    const message: DashScopeMessage = {
      type: "text",
      content: text,
    };
    this.send(message);
  }

  private handleMessage(data: ArrayBuffer | string): void {
    try {
      let parsed: DashScopeMessage;

      if (data instanceof ArrayBuffer) {
        const uint8Array = new Uint8Array(data);
        const base64 = this.arrayBufferToBase64(uint8Array);
        this.emit("audio", { type: "audio", data: base64 } as DashScopeAudioChunk);
        return;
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
        this.emit("error", new Error(parsed.message as string || "Unknown error"));
      }

      this.emit("message", parsed);
    } catch (err) {
      this.emit("error", err);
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

    setTimeout(() => {
      if (this.config && !this.isIntentionalClose) {
        this.connect(this.config).catch((err) => {
          this.emit("error", err);
        });
      }
    }, delay);
  }

  close(): void {
    this.isIntentionalClose = true;
    this.reconnectAttempts = this.maxReconnectAttempts;

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.isConnected = false;
    this.isConnecting = false;
    this.messageQueue = [];
  }

  get readyState(): number {
    if (!this.ws) return 3;
    return this.ws.readyState ?? 3;
  }

  get connected(): boolean {
    return this.isConnected;
  }
}
