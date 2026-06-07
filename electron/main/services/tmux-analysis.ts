import log from "electron-log/main";
import type { IntelligenceConfig, IntelligenceProviderConfig } from "../config/types.js";
import type { TmuxAdapter } from "../tmux/adapter.js";
import type { AiUsageRepository } from "../storage/ai-usage.js";
import type { AiLogRepository } from "../storage/ai-logs.js";
import { randomHex } from "../storage/utils.js";
import type { OperationResponse, WindowInfo } from "../../shared/types.js";

interface TmuxAnalysisOptions {
  targetName: string;
  session: string;
  config: IntelligenceConfig;
}

interface ProviderResponse {
  content: Record<string, unknown>;
  raw: unknown;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

interface AnalyzeWindowResult {
  status: "success" | "error";
}

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";

export class TmuxAnalysisService {
  constructor(
    private readonly tmux: TmuxAdapter,
    private readonly usageRepo: AiUsageRepository,
    private readonly aiLogRepo: AiLogRepository | null = null,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async analyzeSession(options: TmuxAnalysisOptions): Promise<OperationResponse> {
    const provider = resolveActiveProvider(options.config);
    const windows = await this.tmux.listWindows(options.session);

    if (windows.length === 0) {
      return {
        targetName: options.targetName,
        session: options.session,
        operation: "analyze",
        status: "empty",
        mode: "local",
      };
    }

    const conversationId = randomHex(16);
    const maxConcurrency = Math.max(1, Math.min(options.config.max_concurrency || 1, windows.length));
    const results = await runWithConcurrency(windows, maxConcurrency, (window) =>
      this.analyzeWindow(options, provider, window, conversationId)
    );

    const successCount = results.filter((result) => result.status === "success").length;
    const errorCount = results.length - successCount;
    const status = successCount > 0 ? (errorCount > 0 ? "partial_success" : "success") : "error";

    return {
      targetName: options.targetName,
      session: options.session,
      operation: "analyze",
      status,
      mode: "local",
    };
  }

  private async analyzeWindow(
    options: TmuxAnalysisOptions,
    provider: IntelligenceProviderConfig,
    window: WindowInfo,
    conversationId: string,
  ): Promise<AnalyzeWindowResult> {
    const startedAt = Date.now();
    const windowTarget = `${options.session}:${window.Index}`;
    let promptText: string | undefined;

    try {
      const captured = await this.tmux.capturePane(window.ActivePaneID || windowTarget);
      const terminalText = trimUtf8(captured, options.config.max_bytes);
      promptText = buildUserPrompt(options.session, window, terminalText);
      const response = await this.requestAnalysis(provider, {
        session: options.session,
        window,
        terminalText,
        timeoutMs: Math.max(1, options.config.timeout_sec || 1) * 1000,
      });

      const durationMs = Date.now() - startedAt;
      this.usageRepo.insert({
        provider: provider.provider,
        model: provider.model,
        target_name: options.targetName,
        session_name: options.session,
        status: "success",
        duration_ms: durationMs,
        prompt_tokens: response.promptTokens,
        completion_tokens: response.completionTokens,
        total_tokens: response.totalTokens,
        window_number: window.Index,
        response_json: JSON.stringify({
          operation: "tmux_window_analysis",
          content: {
            operation: "tmux_window_analysis",
            session: options.session,
            window: window.Name,
            windowNumber: window.Index,
            ...response.content,
          },
          raw: response.raw,
        }),
      });

      this.aiLogRepo?.insert({
        conversation_id: conversationId,
        event_kind: "completion",
        model: provider.model,
        status: "success",
        prompt_text: promptText,
        metrics_json: JSON.stringify({
          promptTokens: response.promptTokens,
          completionTokens: response.completionTokens,
          totalTokens: response.totalTokens,
        }),
        duration_ms: durationMs,
        raw_event_json: JSON.stringify(response.raw),
      });

      return { status: "success" };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error(`Tmux analysis failed for ${windowTarget}:`, err);
      const durationMs = Date.now() - startedAt;
      this.usageRepo.insert({
        provider: provider.provider,
        model: provider.model,
        target_name: options.targetName,
        session_name: options.session,
        status: "error",
        duration_ms: durationMs,
        error_message: message,
        window_number: window.Index,
        response_json: JSON.stringify({
          operation: "tmux_window_analysis",
          content: {
            operation: "tmux_window_analysis",
            session: options.session,
            window: window.Name,
            windowNumber: window.Index,
            status: "error",
            summary: message,
          },
        }),
      });

      this.aiLogRepo?.insert({
        conversation_id: conversationId,
        event_kind: "completion",
        model: provider.model,
        status: "error",
        prompt_text: promptText,
        error_message: message,
        duration_ms: durationMs,
      });

      return { status: "error" };
    }
  }

  private async requestAnalysis(
    provider: IntelligenceProviderConfig,
    options: { session: string; window: WindowInfo; terminalText: string; timeoutMs: number },
  ): Promise<ProviderResponse> {
    if (provider.provider === "anthropic") {
      return this.requestAnthropic(provider, options);
    }
    return this.requestOpenAiCompatible(provider, options);
  }

  private async requestOpenAiCompatible(
    provider: IntelligenceProviderConfig,
    options: { session: string; window: WindowInfo; terminalText: string; timeoutMs: number },
  ): Promise<ProviderResponse> {
    const url = appendPath(provider.base_url || DEFAULT_OPENAI_BASE_URL, "/chat/completions");
    const response = await this.fetchJson(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provider.api_key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: buildUserPrompt(options.session, options.window, options.terminalText) },
        ],
      }),
    }, options.timeoutMs);

    const content = extractOpenAiContent(response);
    const usage = isRecord(response.usage) ? response.usage : {};
    return {
      content,
      raw: response,
      promptTokens: asNumber(usage.prompt_tokens),
      completionTokens: asNumber(usage.completion_tokens),
      totalTokens: asNumber(usage.total_tokens),
    };
  }

  private async requestAnthropic(
    provider: IntelligenceProviderConfig,
    options: { session: string; window: WindowInfo; terminalText: string; timeoutMs: number },
  ): Promise<ProviderResponse> {
    const response = await this.fetchJson(appendPath(provider.base_url || DEFAULT_ANTHROPIC_BASE_URL, "/messages"), {
      method: "POST",
      headers: {
        "x-api-key": provider.api_key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 700,
        temperature: 0.2,
        messages: [
          {
            role: "user",
            content: `${buildSystemPrompt()}\n\n${buildUserPrompt(options.session, options.window, options.terminalText)}`,
          },
        ],
      }),
    }, options.timeoutMs);

    const content = extractAnthropicContent(response);
    const usage = isRecord(response.usage) ? response.usage : {};
    const promptTokens = asNumber(usage.input_tokens);
    const completionTokens = asNumber(usage.output_tokens);
    return {
      content,
      raw: response,
      promptTokens,
      completionTokens,
      totalTokens:
        promptTokens === undefined && completionTokens === undefined
          ? undefined
          : (promptTokens ?? 0) + (completionTokens ?? 0),
    };
  }

  private async fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchImpl(url, { ...init, signal: controller.signal });
      const text = await response.text();
      const parsed = parseJson(text);

      if (!response.ok) {
        const message =
          isRecord(parsed) && typeof parsed.error === "object"
            ? JSON.stringify(parsed.error)
            : text || `HTTP ${response.status}`;
        throw new Error(message);
      }

      if (!isRecord(parsed)) {
        throw new Error("AI provider returned a non-object response");
      }

      return parsed;
    } finally {
      clearTimeout(timeout);
    }
  }
}

function resolveActiveProvider(config: IntelligenceConfig): IntelligenceProviderConfig {
  if (!config.enabled) {
    throw new Error("Window Analysis is disabled");
  }

  const provider = config.providers.find((item) => item.name === config.active_provider) ?? config.providers[0];
  if (!provider) {
    throw new Error("No Window Analysis provider configured");
  }
  if (!provider.model.trim()) {
    throw new Error(`Window Analysis provider "${provider.name}" has no model`);
  }
  if (!provider.api_key.trim()) {
    throw new Error(`Window Analysis provider "${provider.name}" has no API key`);
  }

  return provider;
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let nextIndex = 0;

  async function runNext(): Promise<void> {
    const index = nextIndex;
    nextIndex += 1;
    const item = items[index];
    if (item === undefined) return;
    results[index] = await worker(item);
    await runNext();
  }

  await Promise.all(Array.from({ length: concurrency }, () => runNext()));
  return results;
}

function buildSystemPrompt(): string {
  return [
    "You analyze tmux window terminal output for a developer desktop app.",
    "Return only compact JSON with keys: application, status, summary.",
    "application should name the apparent app/process or shell context.",
    "status should be one of: active, idle, warning, error, unknown.",
    "summary should be one concise sentence in Simplified Chinese about what is happening and any visible risk.",
  ].join(" ");
}

function buildUserPrompt(session: string, window: WindowInfo, terminalText: string): string {
  return [
    `Session: ${session}`,
    `Window ${window.Index}: ${window.Name}`,
    "Terminal output:",
    terminalText.trim() || "(empty)",
  ].join("\n");
}

function extractOpenAiContent(response: Record<string, unknown>): Record<string, unknown> {
  const choices = Array.isArray(response.choices) ? response.choices : [];
  const firstChoice = choices[0];
  const message = isRecord(firstChoice) && isRecord(firstChoice.message) ? firstChoice.message : null;
  const content = typeof message?.content === "string" ? message.content : "";
  return parseContent(content);
}

function extractAnthropicContent(response: Record<string, unknown>): Record<string, unknown> {
  const blocks = Array.isArray(response.content) ? response.content : [];
  const text = blocks
    .map((block) => (isRecord(block) && typeof block.text === "string" ? block.text : ""))
    .filter((item) => item.length > 0)
    .join("\n");
  return parseContent(text);
}

function parseContent(content: string): Record<string, unknown> {
  const parsed = parseJson(content);
  if (isRecord(parsed)) {
    return normalizeAnalysisContent(parsed);
  }

  return normalizeAnalysisContent({
    application: "unknown",
    status: "unknown",
    summary: content.trim() || "No analysis summary returned",
  });
}

function normalizeAnalysisContent(content: Record<string, unknown>): Record<string, unknown> {
  return {
    application: typeof content.application === "string" ? content.application : "unknown",
    status: typeof content.status === "string" ? content.status : "unknown",
    summary: typeof content.summary === "string" ? content.summary : "No summary returned",
  };
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function appendPath(baseUrl: string, path: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith(path)) {
    return trimmed;
  }
  return `${trimmed}${path}`;
}

function trimUtf8(value: string, maxBytes: number): string {
  if (maxBytes <= 0) return value;
  const buffer = Buffer.from(value, "utf8");
  if (buffer.byteLength <= maxBytes) return value;
  return buffer.subarray(buffer.byteLength - maxBytes).toString("utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
