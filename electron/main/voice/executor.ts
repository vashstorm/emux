/**
 * Voice Executor - Orchestrates voice session lifecycle
 * Integrates policy enforcement, DashScope client, audit logging, and history
 */

import type { ConfigStore } from "../config/store.js";
import type { OmniConfig } from "../config/types.js";
import { DashScopeClient, type DashScopeConfig, type DashScopeMessage } from "./client.js";
import {
  checkVoicePolicy,
  checkDestructiveActionConfirmation,
  type VoicePolicyCheckResult,
} from "./policy.js";
import { voiceAuditLogger } from "./audit.js";
import { voiceHistoryService, type VoiceHistoryQuery } from "./history.js";
import { randomHex } from "../storage/utils.js";
import log from "electron-log/main";
import { EventEmitter } from "events";

export interface VoiceSession {
  sessionId: string;
  conversationId: string;
  model: string;
  startTime: number;
  isActive: boolean;
}

export interface VoiceExecutorEvents {
  audio: (data: { type: "audio"; data: string }) => void;
  transcript: (data: { type: "transcript"; text: string }) => void;
  error: (error: Error) => void;
  close: () => void;
}

const MAX_PENDING_CHUNKS = 50;
const DEFAULT_BACKPRESSURE_MESSAGE = "voice backpressure - too many pending chunks";

export class VoiceExecutor extends EventEmitter {
  private configStore: ConfigStore | null = null;
  private client: DashScopeClient | null = null;
  private currentSession: VoiceSession | null = null;
  private pendingChunks = 0;
  private audioBuffer: Uint8Array[] = [];

  constructor() {
    super();
  }

  configure(configStore: ConfigStore): void {
    this.configStore = configStore;
    this.configureAudit();
  }

  private configureAudit(): void {
    if (!this.configStore) return;

    const config = this.configStore.snapshot();
    voiceAuditLogger.configure(config.omni.audit_log_path, config.omni.enabled);
  }

  private emitError(error: Error): void {
    if (this.listenerCount("error") > 0) {
      this.emit("error", error);
    }
  }

  private emitOutput(event: Record<string, unknown>): void {
    this.emit("output", event);
  }

  private normalizeDashScopeMessage(message: DashScopeMessage): Record<string, unknown> | null {
    switch (message.type) {
      case "session.created":
      case "session.updated":
        return { type: "connected" };
      case "conversation.item.input_audio_transcription.completed": {
        const text = typeof message.transcript === "string" ? message.transcript : "";
        return text ? { type: "transcript_done", text } : null;
      }
      case "response.text.delta":
      case "response.audio_transcript.delta": {
        const text = typeof message.delta === "string" ? message.delta : "";
        return text ? { type: "assistant_delta", text } : null;
      }
      case "response.text.done":
      case "response.audio_transcript.done": {
        const text =
          typeof message.text === "string"
            ? message.text
            : typeof message.transcript === "string"
              ? message.transcript
              : "";
        return text ? { type: "assistant_message", text } : null;
      }
      case "response.audio.delta": {
        const pcm16Base64 = typeof message.delta === "string" ? message.delta : "";
        return pcm16Base64 ? { type: "audio_delta", pcm16Base64, sampleRate: 24000 } : null;
      }
      case "response.done": {
        const response = message.response;
        const usage =
          response && typeof response === "object" && !Array.isArray(response)
            ? (response as Record<string, unknown>).usage
            : message.usage;
        if (!usage || typeof usage !== "object" || Array.isArray(usage)) {
          return null;
        }
        const usageRecord = usage as Record<string, unknown>;
        const inputTokens = Number(usageRecord.input_tokens ?? 0);
        const outputTokens = Number(usageRecord.output_tokens ?? 0);
        const totalTokens = Number(usageRecord.total_tokens ?? inputTokens + outputTokens);
        return {
          type: "token_usage",
          usage: {
            inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
            outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
            totalTokens: Number.isFinite(totalTokens) ? totalTokens : 0,
          },
        };
      }
      case "error": {
        const error = message.error;
        const errorRecord =
          error && typeof error === "object" && !Array.isArray(error)
            ? (error as Record<string, unknown>)
            : {};
        const code =
          typeof errorRecord.code === "string"
            ? errorRecord.code
            : typeof message.code === "string"
              ? message.code
              : "dashscope_error";
        const errorMessage =
          typeof errorRecord.message === "string"
            ? errorRecord.message
            : typeof message.message === "string"
              ? message.message
              : "DashScope realtime error";
        return { type: "error", code, message: errorMessage };
      }
      default:
        return null;
    }
  }

  async startSession(): Promise<{ sessionId: string; conversationId: string }> {
    if (!this.configStore) {
      throw new Error("VoiceExecutor not configured - call configure() first");
    }

    const config = this.configStore.snapshot();
    const omni = config.omni;

    const policyResult = checkVoicePolicy(omni, "start");
    if (!policyResult.allowed) {
      voiceAuditLogger.logPolicyRejected(undefined, "voice:start", policyResult.message || "unknown");
      throw new Error(policyResult.message);
    }

    if (this.currentSession?.isActive) {
      throw new Error("Session already active");
    }

    const apiKey = omni.dashscope_api_key;
    if (!apiKey || apiKey.trim() === "") {
      throw new Error("DashScope API key not configured");
    }

    const endpoint = omni.endpoint;
    if (!endpoint || endpoint.trim() === "") {
      throw new Error("DashScope endpoint not configured");
    }

    if (!endpoint.startsWith("wss://")) {
      throw new Error("DashScope endpoint must use wss:// protocol");
    }

    const sessionId = randomHex(16);
    const conversationId = randomHex(16);

    this.client = new DashScopeClient();

    this.client.on("audio", (data: { type: "audio"; data: string }) => {
      this.emitOutput({ type: "audio_delta", pcm16Base64: data.data, sampleRate: 24000 });
    });

    this.client.on("transcript", (data: { type: "transcript"; text: string }) => {
      this.emitOutput({ type: "assistant_message", text: data.text });
      voiceHistoryService.addMessage(
        conversationId,
        "assistant",
        "transcript",
        data.text
      );
    });

    this.client.on("message", (message: DashScopeMessage) => {
      const output = this.normalizeDashScopeMessage(message);
      if (!output) {
        return;
      }
      this.emitOutput(output);

      if (output.type === "transcript_done" && typeof output.text === "string") {
        voiceHistoryService.addMessage(
          conversationId,
          "user",
          "transcript",
          output.text
        );
      }
      if (output.type === "assistant_message" && typeof output.text === "string") {
        voiceHistoryService.addMessage(
          conversationId,
          "assistant",
          "assistant_text",
          output.text
        );
      }
    });

    this.client.on("error", (error: Error) => {
      log.error(`[VoiceExecutor] WebSocket error: ${error.message}`);
      voiceAuditLogger.logApiError(sessionId, conversationId, error.message);
      this.emitError(error);
    });

    this.client.on("close", () => {
      if (this.currentSession?.isActive) {
        this.emit("close");
      }
    });

    try {
      const dashscopeConfig: DashScopeConfig = {
        apiKey,
        endpoint: omni.endpoint,
        model: omni.model,
        voice: omni.voice,
        vadEnabled: omni.vad_enabled,
        vadThreshold: omni.vad_threshold,
      };

      await this.client.connect(dashscopeConfig);

      this.currentSession = {
        sessionId,
        conversationId,
        model: omni.model,
        startTime: Date.now(),
        isActive: true,
      };

      voiceAuditLogger.logSessionStart(sessionId, conversationId, omni.model);

      log.info(`[VoiceExecutor] Session started: ${sessionId}`);
    } catch (err) {
      const error = err as Error;
      if (sessionId && conversationId) {
        voiceAuditLogger.logSessionError(sessionId, conversationId, error.message);
      }
      this.client?.close();
      this.client = null;
      throw err;
    }

    return { sessionId, conversationId };
  }

  sendAudio(audioData: Uint8Array): VoicePolicyCheckResult {
    if (!this.currentSession?.isActive || !this.client) {
      return {
        allowed: false,
        code: "bad_request",
        message: "No active session",
      };
    }

    if (this.pendingChunks >= MAX_PENDING_CHUNKS) {
      voiceAuditLogger.logPolicyRejected(
        this.currentSession.sessionId,
        "voice:sendAudio",
        DEFAULT_BACKPRESSURE_MESSAGE
      );
      return {
        allowed: false,
        code: "bad_request",
        message: DEFAULT_BACKPRESSURE_MESSAGE,
      };
    }

    const config = this.configStore?.snapshot();
    if (config) {
      const policyResult = checkVoicePolicy(config.omni, "sendAudio");
      if (!policyResult.allowed) {
        return policyResult;
      }
    }

    this.pendingChunks++;

    try {
      this.client.sendAudio(audioData);
      voiceAuditLogger.logAudioSent(
        this.currentSession.sessionId,
        this.currentSession.conversationId,
        audioData.byteLength
      );

      voiceHistoryService.addMessage(
        this.currentSession.conversationId,
        "user",
        "audio",
        "",
        { eventJson: JSON.stringify({ size: audioData.byteLength }) }
      );
    } catch (err) {
      this.pendingChunks = Math.max(0, this.pendingChunks - 1);
      throw err;
    }

    this.pendingChunks = Math.max(0, this.pendingChunks - 1);
    return { allowed: true };
  }

  sendText(text: string): VoicePolicyCheckResult {
    if (!this.currentSession?.isActive || !this.client) {
      return {
        allowed: false,
        code: "bad_request",
        message: "No active session",
      };
    }

    const config = this.configStore?.snapshot();
    if (config) {
      const policyResult = checkVoicePolicy(config.omni, "sendText");
      if (!policyResult.allowed) {
        return policyResult;
      }
    }

    try {
      this.client.sendText(text);

      voiceHistoryService.addMessage(
        this.currentSession.conversationId,
        "user",
        "text",
        text
      );
    } catch (err) {
      throw err;
    }

    return { allowed: true };
  }

  sendMessage(message: DashScopeMessage): VoicePolicyCheckResult {
    if (!this.currentSession?.isActive || !this.client) {
      return {
        allowed: false,
        code: "bad_request",
        message: "No active session",
      };
    }

    const config = this.configStore?.snapshot();
    if (config) {
      const policyResult = checkVoicePolicy(config.omni, "sendMessage");
      if (!policyResult.allowed) {
        return policyResult;
      }
    }

    switch (message.type) {
      case "stop_listening":
      case "start_listening":
        break;
      case "stop_response":
        this.client.cancelResponse();
        break;
      case "session_context":
        this.client.send({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: "user",
            content: [
              {
                type: "input_text",
                text: `Current Emux context: ${JSON.stringify(message)}`,
              },
            ],
          },
        });
        break;
      case "confirm_action":
      case "cancel_action":
        break;
      default:
        this.client.send(message);
    }
    return { allowed: true };
  }

  async stopSession(): Promise<void> {
    if (!this.currentSession) {
      return;
    }

    const sessionId = this.currentSession.sessionId;
    const conversationId = this.currentSession.conversationId;
    const durationMs = Date.now() - this.currentSession.startTime;

    if (this.client) {
      this.client.close();
      this.client = null;
    }

    this.currentSession.isActive = false;
    this.currentSession = null;
    this.pendingChunks = 0;
    this.audioBuffer = [];

    voiceAuditLogger.logSessionStop(sessionId, conversationId, durationMs);
    log.info(`[VoiceExecutor] Session stopped: ${sessionId}`);
  }

  getHistory(query: VoiceHistoryQuery) {
    return voiceHistoryService.getHistory(query);
  }

  clearHistory(): void {
    voiceHistoryService.clearHistory();
  }

  getActiveSession(): VoiceSession | null {
    return this.currentSession;
  }

  isSessionActive(): boolean {
    return this.currentSession?.isActive ?? false;
  }

  checkActionConfirmation(action: string): VoicePolicyCheckResult {
    return checkDestructiveActionConfirmation(action);
  }

  getConfig(): { dashscopeApiKeyConfigured: boolean } | null {
    if (!this.configStore) return null;

    const config = this.configStore.snapshot();
    const key = config.omni.dashscope_api_key;
    return {
      dashscopeApiKeyConfigured: !!(key && key.trim() !== ""),
    };
  }
}

export const voiceExecutor = new VoiceExecutor();
