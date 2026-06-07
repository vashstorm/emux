import { describe, it, expect, vi } from "vitest";
import { TmuxAnalysisService } from "./tmux-analysis.js";
import { defaultConfig } from "../config/defaults.js";
import type { TmuxAdapter } from "../tmux/adapter.js";
import type { AiUsageRepository, NewAiUsageEvent } from "../storage/ai-usage.js";

function makeConfig() {
  const config = defaultConfig().intelligence;
  return {
    ...config,
    enabled: true,
    active_provider: "openai-main",
    max_concurrency: 1,
    providers: [
      {
        name: "openai-main",
        provider: "openai",
        model: "gpt-4o-mini",
        api_key: "sk-test",
        base_url: "https://example.test/v1",
      },
    ],
  };
}

function makeResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("TmuxAnalysisService", () => {
  it("analyzes windows and records successful usage events", async () => {
    const inserted: NewAiUsageEvent[] = [];
    const tmux = {
      listWindows: vi.fn().mockResolvedValue([
        {
          ID: "@1",
          Name: "server",
          Index: 0,
          Active: true,
          PaneCount: 1,
          ActivePaneID: "%1",
          ActivePaneTitle: "node",
        },
      ]),
      capturePane: vi.fn().mockResolvedValue("npm run dev\nready on :7331"),
    } as unknown as TmuxAdapter;
    const usageRepo = {
      insert: vi.fn((event: NewAiUsageEvent) => {
        inserted.push(event);
        return { id: "evt-1", created_at: "2026-01-01T00:00:00.000Z", ...event };
      }),
    } as unknown as AiUsageRepository;
    const fetchImpl = vi.fn().mockResolvedValue(
      makeResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                application: "Vite dev server",
                status: "active",
                summary: "Development server is running.",
              }),
            },
          },
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 6,
          total_tokens: 16,
        },
      }),
    ) as unknown as typeof fetch;

    const service = new TmuxAnalysisService(tmux, usageRepo, null, fetchImpl);
    const result = await service.analyzeSession({
      targetName: "local",
      session: "dev",
      config: makeConfig(),
    });

    expect(result.status).toBe("success");
    expect(tmux.capturePane).toHaveBeenCalledWith("%1");
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://example.test/v1/chat/completions",
      expect.objectContaining({ method: "POST" }),
    );
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.status).toBe("success");
    expect(inserted[0]?.window_number).toBe(0);
    expect(inserted[0]?.total_tokens).toBe(16);
    const responseJson = JSON.parse(inserted[0]?.response_json ?? "{}");
    expect(responseJson.content.summary).toBe("Development server is running.");
  });

  it("fails fast when window analysis is disabled", async () => {
    const tmux = {
      listWindows: vi.fn(),
      capturePane: vi.fn(),
    } as unknown as TmuxAdapter;
    const usageRepo = {
      insert: vi.fn(),
    } as unknown as AiUsageRepository;
    const service = new TmuxAnalysisService(tmux, usageRepo, null, vi.fn() as unknown as typeof fetch);
    const config = makeConfig();
    config.enabled = false;

    await expect(
      service.analyzeSession({
        targetName: "local",
        session: "dev",
        config,
      }),
    ).rejects.toThrow("Window Analysis is disabled");
    expect(tmux.listWindows).not.toHaveBeenCalled();
    expect(usageRepo.insert).not.toHaveBeenCalled();
  });

  it("records provider errors per window", async () => {
    const inserted: NewAiUsageEvent[] = [];
    const tmux = {
      listWindows: vi.fn().mockResolvedValue([
        {
          ID: "@2",
          Name: "tests",
          Index: 1,
          Active: false,
          PaneCount: 1,
          ActivePaneID: "%2",
          ActivePaneTitle: "vitest",
        },
      ]),
      capturePane: vi.fn().mockResolvedValue("FAIL src/example.test.ts"),
    } as unknown as TmuxAdapter;
    const usageRepo = {
      insert: vi.fn((event: NewAiUsageEvent) => {
        inserted.push(event);
        return { id: "evt-2", created_at: "2026-01-01T00:00:00.000Z", ...event };
      }),
    } as unknown as AiUsageRepository;
    const fetchImpl = vi.fn().mockResolvedValue(
      makeResponse({ error: { message: "rate limited" } }, false, 429),
    ) as unknown as typeof fetch;

    const service = new TmuxAnalysisService(tmux, usageRepo, null, fetchImpl);
    const result = await service.analyzeSession({
      targetName: "local",
      session: "dev",
      config: makeConfig(),
    });

    expect(result.status).toBe("error");
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.status).toBe("error");
    expect(inserted[0]?.error_message).toContain("rate limited");
  });
});
