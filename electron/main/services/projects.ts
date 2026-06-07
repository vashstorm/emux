import log from "electron-log/main";
import type { Project } from "../../shared/types.js";
import type { ProjectRepository, NewProject, UpdateProject } from "../storage/projects.js";
import type { TmuxAdapter } from "../tmux/adapter.js";
import type { ConfigStore } from "../config/store.js";
import type { IntelligenceConfig, IntelligenceProviderConfig } from "../config/types.js";
import type { AiUsageRepository } from "../storage/ai-usage.js";
import type { AiLogRepository } from "../storage/ai-logs.js";
import { randomHex } from "../storage/utils.js";

interface ProviderHtmlResponse {
  html: string;
  raw: unknown;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";

export class ProjectService {
  constructor(
    private readonly projectRepo: ProjectRepository,
    private readonly tmux: TmuxAdapter,
    private readonly configStore?: ConfigStore,
    private readonly usageRepo?: AiUsageRepository,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly aiLogRepo?: AiLogRepository,
  ) {}

  list(): Project[] {
    const projects = this.projectRepo.list();
    return projects.map(this.toProjectResponse);
  }

  getById(id: string): Project | undefined {
    const project = this.projectRepo.getById(id);
    return project ? this.toProjectResponse(project) : undefined;
  }

  create(data: { name: string; path: string; description?: string }): Project {
    const newProject: NewProject = {
      name: data.name,
      path: data.path,
      description: data.description || "",
    };
    const created = this.projectRepo.create(newProject);
    return this.toProjectResponse(created);
  }

  update(id: string, data: { name?: string; path?: string; description?: string }): Project {
    const update: UpdateProject = {
      name: data.name,
      path: data.path,
      description: data.description,
    };
    const updated = this.projectRepo.update(id, update);
    if (!updated) {
      throw new Error(`project not found: ${id}`);
    }
    return this.toProjectResponse(updated);
  }

  delete(id: string): void {
    this.projectRepo.delete(id);
  }

  async launch(id: string): Promise<{ targetName: string; operation: string; status: string; mode: string }> {
    const project = this.projectRepo.getById(id);
    if (!project) {
      throw new Error(`project not found: ${id}`);
    }

    const sessionName = project.session_name || project.name;
    const hasSession = await this.tmux.hasSession(sessionName);

    if (!hasSession) {
      await this.tmux.newSession(sessionName);
    }

    return {
      targetName: id,
      operation: "launch",
      status: "success",
      mode: "local",
    };
  }

  async syncFromTmux(id: string): Promise<{ targetName: string; operation: string; status: string; mode: string }> {
    const project = this.projectRepo.getById(id);
    if (!project) {
      throw new Error(`project not found: ${id}`);
    }

    const sessionName = project.session_name || project.name;
    const allSessions = await this.tmux.listSessions();

    const matchingSessions = allSessions.filter((s) => s.name?.startsWith(sessionName));

    if (matchingSessions.length > 0) {
      const firstSession = matchingSessions[0];
      if (!firstSession?.name) {
        return {
          targetName: id,
          operation: "sync",
          status: "success",
          mode: "local",
        };
      }
      const windows = await this.tmux.listWindows(firstSession.name);

      const layoutJson = JSON.stringify({
        schemaVersion: 1,
        windows: windows.map((w) => ({
          name: w.Name,
          number: w.Index,
        })),
      });

      const now = new Date().toISOString();
      this.projectRepo.updateSnapshot(id, layoutJson, "running", now, project);
    }

    return {
      targetName: id,
      operation: "sync",
      status: "success",
      mode: "local",
    };
  }

  async generateAiHtml(id: string): Promise<{ targetName: string; operation: string; status: string; mode: string }> {
    const project = this.projectRepo.getById(id);
    if (!project) {
      throw new Error(`project not found: ${id}`);
    }

    const startedAt = Date.now();
    const conversationId = randomHex(16);
    const generating = this.projectRepo.updateAiResult(id, project.ai_html, "generating", "", project);
    const current = generating ?? project;
    const config = this.configStore?.snapshot().intelligence;
    let activeProvider: IntelligenceProviderConfig | undefined;

    try {
      if (!config) {
        throw new Error("AI provider not configured");
      }
      activeProvider = resolveActiveProvider(config);
      const response = await this.requestProjectHtml(activeProvider, {
        project: current,
        timeoutMs: Math.max(1, config.timeout_sec || 1) * 1000,
      });

      this.projectRepo.updateAiResult(id, response.html, "completed", "", current);
      const durationMs = Date.now() - startedAt;
      this.usageRepo?.insert({
        project_id: id,
        provider: activeProvider.provider,
        model: activeProvider.model,
        target_name: id,
        session_name: project.session_name,
        status: "success",
        duration_ms: durationMs,
        prompt_tokens: response.promptTokens,
        completion_tokens: response.completionTokens,
        total_tokens: response.totalTokens,
        response_json: JSON.stringify({
          operation: "project_ai_html",
          summary: "Project AI HTML generated",
          htmlBytes: Buffer.byteLength(response.html, "utf8"),
          raw: response.raw,
        }),
      });

      this.aiLogRepo?.insert({
        conversation_id: conversationId,
        event_kind: "completion",
        model: activeProvider.model,
        status: "success",
        prompt_text: buildProjectHtmlUserPrompt(current),
        metrics_json: JSON.stringify({
          promptTokens: response.promptTokens,
          completionTokens: response.completionTokens,
          totalTokens: response.totalTokens,
        }),
        duration_ms: durationMs,
        raw_event_json: JSON.stringify(response.raw),
      });

      return {
        targetName: id,
        operation: "generateAiHtml",
        status: "success",
        mode: "local",
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error("Project AI HTML generation failed:", err);
      this.projectRepo.updateAiResult(id, current.ai_html, "error", message, current);
      const errorDurationMs = Date.now() - startedAt;
      this.usageRepo?.insert({
        project_id: id,
        provider: activeProvider?.provider || config?.provider || config?.active_provider || "",
        model: activeProvider?.model || config?.model || "",
        target_name: id,
        session_name: project.session_name,
        status: "error",
        duration_ms: errorDurationMs,
        error_message: message,
        response_json: JSON.stringify({
          operation: "project_ai_html",
          summary: "Project AI HTML generation failed",
          error: message,
        }),
      });

      this.aiLogRepo?.insert({
        conversation_id: conversationId,
        event_kind: "completion",
        model: activeProvider?.model || config?.model || "",
        status: "error",
        error_message: message,
        duration_ms: errorDurationMs,
      });

      throw err;
    }
  }

  private async requestProjectHtml(
    provider: IntelligenceProviderConfig,
    options: { project: ProjectRepositoryProject; timeoutMs: number }
  ): Promise<ProviderHtmlResponse> {
    if (provider.provider === "anthropic") {
      return this.requestAnthropicHtml(provider, options);
    }
    return this.requestOpenAiCompatibleHtml(provider, options);
  }

  private async requestOpenAiCompatibleHtml(
    provider: IntelligenceProviderConfig,
    options: { project: ProjectRepositoryProject; timeoutMs: number }
  ): Promise<ProviderHtmlResponse> {
    const response = await this.fetchJson(
      appendPath(provider.base_url || DEFAULT_OPENAI_BASE_URL, "/chat/completions"),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provider.api_key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.2,
          messages: [
            { role: "system", content: buildProjectHtmlSystemPrompt() },
            { role: "user", content: buildProjectHtmlUserPrompt(options.project) },
          ],
        }),
      },
      options.timeoutMs
    );
    const choices = Array.isArray(response.choices) ? response.choices : [];
    const firstChoice = choices[0];
    const message = isRecord(firstChoice) && isRecord(firstChoice.message) ? firstChoice.message : null;
    const html = sanitizeGeneratedHtml(typeof message?.content === "string" ? message.content : "");
    const usage = isRecord(response.usage) ? response.usage : {};

    return {
      html,
      raw: response,
      promptTokens: asNumber(usage.prompt_tokens),
      completionTokens: asNumber(usage.completion_tokens),
      totalTokens: asNumber(usage.total_tokens),
    };
  }

  private async requestAnthropicHtml(
    provider: IntelligenceProviderConfig,
    options: { project: ProjectRepositoryProject; timeoutMs: number }
  ): Promise<ProviderHtmlResponse> {
    const response = await this.fetchJson(
      appendPath(provider.base_url || DEFAULT_ANTHROPIC_BASE_URL, "/messages"),
      {
        method: "POST",
        headers: {
          "x-api-key": provider.api_key,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: provider.model,
          max_tokens: 2000,
          temperature: 0.2,
          messages: [
            {
              role: "user",
              content: `${buildProjectHtmlSystemPrompt()}\n\n${buildProjectHtmlUserPrompt(options.project)}`,
            },
          ],
        }),
      },
      options.timeoutMs
    );
    const blocks = Array.isArray(response.content) ? response.content : [];
    const html = sanitizeGeneratedHtml(
      blocks
        .map((block) => (isRecord(block) && typeof block.text === "string" ? block.text : ""))
        .filter((item) => item.length > 0)
        .join("\n")
    );
    const usage = isRecord(response.usage) ? response.usage : {};
    const promptTokens = asNumber(usage.input_tokens);
    const completionTokens = asNumber(usage.output_tokens);

    return {
      html,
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

  private toProjectResponse(project: ProjectRepositoryProject): Project {
    return {
      id: project.id,
      name: project.name,
      path: project.path,
      description: project.description,
      sessionName: project.session_name,
      status: project.status,
      workdir: project.workdir,
      layoutJson: project.layout_json,
      detailsJson: project.details_json,
      progressJson: project.progress_json,
      aiHtml: project.ai_html,
      aiStatus: project.ai_status,
      aiError: project.ai_error,
      lastSyncedAt: project.last_synced_at,
      schemaVersion: project.schema_version,
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    };
  }
}

type ProjectRepositoryProject = {
  id: string;
  name: string;
  path: string;
  description: string;
  session_name: string;
  status: string;
  workdir: string;
  layout_json: string;
  details_json: string;
  progress_json: string;
  ai_html: string;
  ai_status: string;
  ai_error: string;
  last_synced_at: string | null;
  schema_version: number;
  created_at: string;
  updated_at: string;
};

function resolveActiveProvider(config: IntelligenceConfig): IntelligenceProviderConfig {
  if (!config.enabled) {
    throw new Error("AI provider not configured");
  }
  const provider = config.providers.find((item) => item.name === config.active_provider) ?? config.providers[0];
  if (!provider) {
    throw new Error("AI provider not configured");
  }
  if (!provider.model.trim()) {
    throw new Error(`AI provider "${provider.name}" has no model`);
  }
  if (!provider.api_key.trim()) {
    throw new Error(`AI provider "${provider.name}" has no API key`);
  }
  return provider;
}

function buildProjectHtmlSystemPrompt(): string {
  return [
    "You generate a compact HTML fragment for a developer project dashboard.",
    "Return only HTML, without markdown fences, scripts, external assets, or a full document wrapper.",
    "Use semantic sections, concise text, and inline-free classless markup that remains readable after sanitization.",
  ].join(" ");
}

function buildProjectHtmlUserPrompt(project: ProjectRepositoryProject): string {
  return [
    `Project name: ${project.name}`,
    `Path: ${project.path || project.workdir || "(unknown)"}`,
    `Description: ${project.description || "(none)"}`,
    `Session: ${project.session_name || "(none)"}`,
    `Status: ${project.status}`,
    "Layout JSON:",
    truncate(project.layout_json || "{}", 12_000),
    "Details JSON:",
    truncate(project.details_json || "{}", 8_000),
    "Progress JSON:",
    truncate(project.progress_json || "{}", 8_000),
  ].join("\n");
}

function sanitizeGeneratedHtml(value: string): string {
  const stripped = value
    .trim()
    .replace(/^```(?:html)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  if (!stripped) {
    throw new Error("AI provider returned empty HTML");
  }

  return stripped;
}

function appendPath(baseUrl: string, path: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith(path)) {
    return trimmed;
  }
  return `${trimmed}${path}`;
}

function truncate(value: string, maxChars: number): string {
  return value.length <= maxChars ? value : value.slice(0, maxChars);
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
