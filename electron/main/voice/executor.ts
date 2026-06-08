/**
 * Voice Executor - Orchestrates voice session lifecycle
 * Integrates policy enforcement, DashScope client, audit logging, and history
 */

import type { ConfigStore } from "../config/store.js";
import type { OmniConfig } from "../config/types.js";
import type { Skill } from "../../shared/types.js";
import {
  DashScopeClient,
  type DashScopeConfig,
  type DashScopeMessage,
  type DashScopeTool,
} from "./client.js";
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
import type { AiLogRepository } from "../storage/ai-logs.js";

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
const DESTRUCTIVE_SKILLS = new Set([
  "clear_ai_logs",
  "cleanup_tmux_analysis",
  "delete_project",
  "delete_session",
  "delete_window",
  "kill_pane",
  "run_claude_prompt",
  "run_codex_prompt",
  "send_to_pane",
]);

interface VoiceSkillProvider {
  list(): Skill[];
}

interface VoiceSkillCatalog {
  instructions: string;
  tools: DashScopeTool[];
  estimatedTokens: number;
}

export class VoiceExecutor extends EventEmitter {
  private configStore: ConfigStore | null = null;
  private skillProvider: VoiceSkillProvider | null = null;
  private client: DashScopeClient | null = null;
  private currentSession: VoiceSession | null = null;
  private pendingChunks = 0;
  private audioBuffer: Uint8Array[] = [];
  private pendingSkillUsageTokens = 0;
  private emittedFunctionCallIds = new Set<string>();
  private aiLogRepo: AiLogRepository | null = null;
  private toolCallStartTimes = new Map<string, number>();

  constructor() {
    super();
  }

  configure(configStore: ConfigStore, skillProvider?: VoiceSkillProvider, aiLogRepo?: AiLogRepository): void {
    this.configStore = configStore;
    this.skillProvider = skillProvider ?? null;
    this.aiLogRepo = aiLogRepo ?? null;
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

  private estimateTokenCount(text: string): number {
    const compact = text.trim();
    if (!compact) return 0;
    return Math.max(1, Math.ceil(compact.length / 4));
  }

  private extractParametersFromPrompt(prompt: string): Record<string, unknown> | undefined {
    const match = prompt.match(/```json\s*([\s\S]*?)```/i);
    if (!match?.[1]) return undefined;

    try {
      const parsed = JSON.parse(match[1]) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : undefined;
    } catch {
      return undefined;
    }
  }

  private skillToTool(skill: Skill): DashScopeTool {
    const prompt = skill.fullPrompt ?? skill.description ?? "";
    const parameters = this.extractParametersFromPrompt(prompt);
    return {
      type: "function",
      function: {
        name: skill.id,
        description: skill.description || skill.name,
        ...(parameters ? { parameters } : {}),
      },
    };
  }

  private buildSkillCatalog(): VoiceSkillCatalog {
    const skills = (this.skillProvider?.list() ?? [])
      .filter((skill) => skill.enabled)
      .sort((a, b) => {
        const fileCompare = (a.sourceFile ?? "").localeCompare(b.sourceFile ?? "");
        if (fileCompare !== 0) return fileCompare;
        return (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0) || a.id.localeCompare(b.id);
      });

    const skillPrompts = skills
      .map((skill) => {
        const prompt = (skill.fullPrompt ?? skill.description ?? "").trim();
        return [`Skill: ${skill.id}`, prompt].filter(Boolean).join("\n");
      })
      .filter(Boolean);

    const instructions = [
      "You are Emux's voice assistant for a local tmux desktop app.",
      "Use the configured tools for UI navigation, tmux operations, projects, settings, and logs. Prefer tool calls over explaining an action when a matching skill exists.",
      "Ask for confirmation before destructive or terminal-writing actions.",
      ...skillPrompts,
    ].join("\n\n");

    const tools = skills.map((skill) => this.skillToTool(skill));
    const estimatedTokens =
      skills.length > 0 ? this.estimateTokenCount(JSON.stringify({ skillPrompts, tools })) : 0;
    return { instructions, tools, estimatedTokens };
  }

  private asFiniteNumber(value: unknown): number | undefined {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }

  private readTokenDetail(usage: Record<string, unknown>, key: string): number | undefined {
    const direct = this.asFiniteNumber(usage[key]);
    if (direct !== undefined) return direct;

    for (const detailsKey of ["input_tokens_details", "prompt_tokens_details"]) {
      const details = usage[detailsKey];
      if (details && typeof details === "object" && !Array.isArray(details)) {
        const nested = this.asFiniteNumber((details as Record<string, unknown>)[key]);
        if (nested !== undefined) return nested;
      }
    }

    return undefined;
  }

  private buildTokenUsageEvent(usageRecord: Record<string, unknown>): Record<string, unknown> {
    const inputTokens =
      this.asFiniteNumber(usageRecord.input_tokens) ??
      this.asFiniteNumber(usageRecord.prompt_tokens) ??
      0;
    const outputTokens =
      this.asFiniteNumber(usageRecord.output_tokens) ??
      this.asFiniteNumber(usageRecord.completion_tokens) ??
      0;
    const totalTokens =
      this.asFiniteNumber(usageRecord.total_tokens) ?? inputTokens + outputTokens;
    const cacheReadTokens =
      this.readTokenDetail(usageRecord, "cache_read_input_tokens") ??
      this.readTokenDetail(usageRecord, "cached_tokens") ??
      0;
    const skillTokens = Math.min(this.pendingSkillUsageTokens, inputTokens);
    this.pendingSkillUsageTokens = 0;

    return {
      type: "token_usage",
      usage: {
        inputTokens,
        outputTokens,
        totalTokens,
        skillTokens,
        cacheReadTokens,
      },
    };
  }

  private parseFunctionArguments(raw: unknown): Record<string, unknown> {
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      return raw as Record<string, unknown>;
    }
    if (typeof raw !== "string" || raw.trim() === "") {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private formatIntentParamValue(value: unknown): string {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) {
      return value
        .map((item) => this.formatIntentParamValue(item))
        .filter(Boolean)
        .join(", ");
    }
    if (value && typeof value === "object") {
      return JSON.stringify(value);
    }
    return "";
  }

  private buildTranscriptCorrection(intent: Record<string, unknown>): Record<string, unknown> | null {
    const skill = typeof intent.skill === "string" ? intent.skill.trim() : "";
    const rawParams = intent.params;
    const params =
      rawParams && typeof rawParams === "object" && !Array.isArray(rawParams)
        ? (rawParams as Record<string, unknown>)
        : {};
    if (!skill) return null;

    const readableSkill = skill.replace(/_/g, " ");
    const paramSummary = Object.entries(params)
      .map(([key, value]) => {
        const formatted = this.formatIntentParamValue(value);
        return formatted ? `${key.replace(/_/g, " ")}: ${formatted}` : "";
      })
      .filter(Boolean)
      .slice(0, 8);

    const text = paramSummary.length > 0
      ? `${readableSkill} (${paramSummary.join(", ")})`
      : readableSkill;

    return {
      type: "transcript_corrected",
      text,
      source: "intent",
    };
  }

  private buildFunctionIntent(
    skill: string,
    rawArguments: unknown,
    rawCallId: unknown
  ): Record<string, unknown> | null {
    if (!skill) return null;

    const params = this.parseFunctionArguments(rawArguments);
    const callId = typeof rawCallId === "string" && rawCallId.trim() ? rawCallId.trim() : undefined;
    const dedupeKey = callId ?? `${skill}:${JSON.stringify(params)}`;
    if (this.emittedFunctionCallIds.has(dedupeKey)) {
      return null;
    }
    this.emittedFunctionCallIds.add(dedupeKey);

    const confirmationRequired = DESTRUCTIVE_SKILLS.has(skill);
    return {
      type: "intent_received",
      skill,
      params,
      confirmationRequired,
      ...(callId ? { callId } : {}),
      ...(confirmationRequired ? { confirmationId: randomHex(16) } : {}),
    };
  }

  private extractFunctionIntent(message: DashScopeMessage): Record<string, unknown> | null {
    if (message.type === "response.function_call_arguments.done") {
      const skill = typeof message.name === "string" ? message.name : "";
      return this.buildFunctionIntent(skill, message.arguments, message.call_id ?? message.callId);
    }

    if (message.type !== "response.done") {
      return null;
    }

    const response = message.response;
    const responseRecord =
      response && typeof response === "object" && !Array.isArray(response)
        ? (response as Record<string, unknown>)
        : {};
    const output = responseRecord.output;
    if (!Array.isArray(output)) {
      return null;
    }

    const functionCall = output.find(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        (item as Record<string, unknown>).type === "function_call",
    );
    const skill = typeof functionCall?.name === "string" ? functionCall.name : "";
    return this.buildFunctionIntent(skill, functionCall?.arguments, functionCall?.call_id ?? functionCall?.callId);
  }

  private stringifyToolOutput(message: DashScopeMessage): string {
    const record = message as Record<string, unknown>;
    const payload = {
      skill: typeof record.skill === "string" ? record.skill : "unknown",
      success: typeof record.error === "string" ? false : true,
      data: record.output ?? null,
      error: typeof record.error === "string" ? record.error : undefined,
    };
    return JSON.stringify(payload);
  }

  private sendToolResult(message: DashScopeMessage): void {
    if (!this.client) {
      return;
    }

    const record = message as Record<string, unknown>;
    const rawCallId = record.callId ?? record.call_id;
    const callId = typeof rawCallId === "string" && rawCallId.trim() ? rawCallId.trim() : "";
    const output = this.stringifyToolOutput(message);

    if (this.aiLogRepo && callId && this.currentSession) {
      const startTime = this.toolCallStartTimes.get(callId);
      const durationMs = startTime !== undefined ? Date.now() - startTime : null;
      this.toolCallStartTimes.delete(callId);
      const isSuccess = typeof record.error !== "string";
      this.aiLogRepo.updateToolCallStatus(
        this.currentSession.conversationId,
        callId,
        isSuccess ? "success" : "error",
        durationMs,
        output,
        isSuccess ? null : String(record.error),
      );
    }

    if (callId) {
      this.client.send({
        type: "conversation.item.create",
        item: {
          type: "function_call_output",
          call_id: callId,
          output,
        },
      });
    } else {
      this.client.send({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Emux tool result: ${output}`,
            },
          ],
        },
      });
    }
    this.client.createResponse();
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
        return this.buildTokenUsageEvent(usage as Record<string, unknown>);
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
    this.emittedFunctionCallIds.clear();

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
      const intent = this.extractFunctionIntent(message);
      if (intent) {
        this.emitOutput(intent);
        if (this.aiLogRepo) {
          const skill = typeof intent.skill === "string" ? intent.skill : null;
          const callId = typeof intent.callId === "string" ? intent.callId : undefined;
          if (skill) {
            if (callId) { this.toolCallStartTimes.set(callId, Date.now()); }
            this.aiLogRepo.insert({
              conversation_id: conversationId,
              event_kind: "tool_call",
              model: omni.model,
              status: "pending",
              tool_name: skill,
              tool_call_id: callId,
              tool_arguments_json: intent.params !== undefined ? JSON.stringify(intent.params) : undefined,
            });
          }
        }
        const transcriptCorrection = this.buildTranscriptCorrection(intent);
        if (transcriptCorrection) {
          this.emitOutput(transcriptCorrection);
          if (this.currentSession?.conversationId && typeof transcriptCorrection.text === "string") {
            voiceHistoryService.correctLatestTranscript(
              this.currentSession.conversationId,
              transcriptCorrection.text
            );
          }
        }
      }

      const output = this.normalizeDashScopeMessage(message);
      if (!output) {
        return;
      }
      this.emitOutput(output);

      if (output.type === "token_usage" && this.aiLogRepo) {
        this.aiLogRepo.insert({
          conversation_id: conversationId,
          event_kind: "completion",
          model: omni.model,
          status: "success",
          metrics_json: JSON.stringify(output.usage ?? {}),
          raw_event_json: JSON.stringify(message),
        });
      }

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
      const skillCatalog = this.buildSkillCatalog();
      if (skillCatalog.instructions.trim()) {
        dashscopeConfig.instructions = skillCatalog.instructions;
      }
      if (skillCatalog.tools.length > 0) {
        dashscopeConfig.tools = skillCatalog.tools;
      }
      this.pendingSkillUsageTokens = skillCatalog.estimatedTokens;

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
      this.pendingSkillUsageTokens = 0;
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
      case "tool_result":
        this.sendToolResult(message);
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
    this.pendingSkillUsageTokens = 0;
    this.toolCallStartTimes.clear();
    this.emittedFunctionCallIds.clear();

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
