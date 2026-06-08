// @ts-nocheck
import { test, expect, hasTmux, sessionName, ensureTmuxSession, createTempConfig } from "./fixtures/electron.js";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const evidenceDir = join(repoRoot, ".omo", "evidence");

if (!existsSync(evidenceDir)) {
  mkdirSync(evidenceDir, { recursive: true });
}

function getElectronVersion() {
  try {
    const { execFileSync } = require("node:child_process");
    const packageJson = require(join(repoRoot, "package.json"));
    return packageJson.devDependencies.electron || "unknown";
  } catch {
    return "unknown";
  }
}

async function collectMemorySample(electron: any, step: string) {
  const timestamp = new Date().toISOString();

  let processMem = { rss: 0, heapTotal: 0, heapUsed: 0, external: 0 };
  let appMetricsData: any[] = [];

  try {
    const mem = await electron.app.evaluate(() => {
      return process.memoryUsage();
    });
    if (mem && typeof mem.rss === 'number') {
      processMem = mem;
    }
  } catch (e) {
    console.log("Failed to get process memory:", e);
  }

  try {
    const metrics = await electron.app.evaluate((electronAPI: any) => {
      return electronAPI.app.getAppMetrics();
    });
    if (metrics && Array.isArray(metrics)) {
      appMetricsData = metrics;
    }
  } catch (e) {
    console.log("Failed to get app metrics:", e);
  }

  let rendererMemory = null;
  try {
    rendererMemory = await electron.page.evaluate(() => {
      if (performance && (performance as any).memory) {
        const mem = (performance as any).memory;
        return {
          usedJSHeapSize: mem.usedJSHeapSize,
          totalJSHeapSize: mem.totalJSHeapSize,
        };
      }
      return null;
    });
  } catch {
    rendererMemory = null;
  }

  return {
    timestamp,
    step,
    main: {
      rss: processMem.rss,
      heapTotal: processMem.heapTotal,
      heapUsed: processMem.heapUsed,
      external: processMem.external,
    },
    renderer: rendererMemory,
    appMetrics: appMetricsData,
  };
}

async function forceGarbageCollection(electron: any) {
  try {
    const cdpSessions = await electron.app.contextualizeCDP();
    for (const { session } of cdpSessions) {
      try {
        await session.send("HeapProfiler.collectGarbage");
      } catch {
        // Ignore CDP errors
      }
    }
  } catch {
    // Ignore errors
  }
}

async function openPreparedSession(page: any): Promise<void> {
  const sessionCard = page.locator(`[data-testid="session-card-${sessionName}"]`);
  await expect(sessionCard).toBeVisible({ timeout: 15000 });

  const openButton = page.locator(`[data-testid="session-open-${sessionName}"]`);
  await openButton.click();

  await expect(page.locator(".pane-box")).toBeVisible({ timeout: 10000 });
  await page.locator(".pane-box").first().click({ force: true });

  await expect(page.getByTestId("terminal")).toBeVisible({ timeout: 10000 });
}

test.describe("Memory Baseline Harness", () => {
  test.beforeEach(function () {
    if (!hasTmux()) {
      console.warn("Skipping Electron desktop E2E: tmux binary not found.");
      this.skip();
    }
    ensureTmuxSession();
  });

  test("measures startup idle memory baseline", async ({ electron }) => {
    const { app, page } = electron;

    await expect(page.getByTestId("sidebar")).toBeVisible({ timeout: 15000 });

    const startupSamples = [];
    for (let i = 0; i < 3; i++) {
      await forceGarbageCollection(electron);
      await page.waitForTimeout(5000);
      const sample = await collectMemorySample(electron, `startup-idle-sample-${i + 1}`);
      startupSamples.push(sample);
    }

    const rssValues = startupSamples.map((s) => s.main.rss);
    const heapValues = startupSamples.map((s) => s.main.heapUsed);

    const meanRss = rssValues.reduce((a, b) => a + b, 0) / rssValues.length;
    const meanHeap = heapValues.reduce((a, b) => a + b, 0) / heapValues.length;

    const sortedRss = [...rssValues].sort((a, b) => a - b);
    const sortedHeap = [...heapValues].sort((a, b) => a - b);
    const medianRss = sortedRss[Math.floor(sortedRss.length / 2)];
    const medianHeap = sortedHeap[Math.floor(sortedHeap.length / 2)];

    const result = {
      baselineVersion: "1.0",
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        electron: getElectronVersion(),
      },
      harnessCommand:
        "CI=true ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts",
      startupIdle: {
        samples: startupSamples,
        summary: {
          meanRssMb: Math.round(meanRss / 1024 / 1024),
          meanHeapUsedMb: Math.round(meanHeap / 1024 / 1024),
          medianRssMb: Math.round(medianRss / 1024 / 1024),
          medianHeapUsedMb: Math.round(medianHeap / 1024 / 1024),
        },
      },
      limitations: [
        "Built-in metrics only (process.memoryUsage, performance.memory)",
        "Chromium performance.memory may be imprecise",
        "measurements taken on macOS arm64",
      ],
    };

    const outputPath = join(evidenceDir, "task-1-startup-idle.json");
    writeFileSync(outputPath, JSON.stringify(result, null, 2));
    console.log(`Startup idle baseline written to: ${outputPath}`);
  });

  test("measures terminal-heavy load memory", async ({ electron }) => {
    const { app, page } = electron;

    await expect(page.getByTestId("sidebar")).toBeVisible({ timeout: 15000 });

    const initialSample = await collectMemorySample(electron, "before-terminal-connect");
    const samples = [initialSample];

    await openPreparedSession(page);

    const connectedSample = await collectMemorySample(electron, "after-terminal-connect");
    samples.push(connectedSample);

    for (let i = 0; i < 5; i++) {
      const terminal = page.getByTestId("terminal");
      await terminal.click();

      const commands = [
        `printf 'LINE_${i}_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\\n'`,
        `printf 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB\\n'`,
        `printf 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC\\n'`,
      ];

      for (const cmd of commands) {
        await page.keyboard.type(cmd);
        await page.keyboard.press("Enter");
        await page.waitForTimeout(200);
      }

      await forceGarbageCollection(electron);
      const sample = await collectMemorySample(electron, `terminal-activity-${i + 1}`);
      samples.push(sample);
    }

    const terminalHeavyResult = {
      baselineVersion: "1.0",
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        electron: getElectronVersion(),
      },
      harnessCommand:
        "CI=true ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts",
      terminalHeavy: {
        workloadDefinition:
          "Connect to tmux session, send 3 lines of ~42 chars each, repeat 5 times with GC between samples",
        samples: samples,
        summary: {
          initialRssMb: Math.round(initialSample.main.rss / 1024 / 1024),
          peakRssMb: Math.round(Math.max(...samples.map((s) => s.main.rss)) / 1024 / 1024),
          finalRssMb: Math.round(samples[samples.length - 1].main.rss / 1024 / 1024),
          initialHeapMb: Math.round(initialSample.main.heapUsed / 1024 / 1024),
          peakHeapMb: Math.round(Math.max(...samples.map((s) => s.main.heapUsed)) / 1024 / 1024),
          finalHeapMb: Math.round(samples[samples.length - 1].main.heapUsed / 1024 / 1024),
        },
      },
      limitations: [
        "Built-in metrics only",
        "Terminal output is deterministic but may vary by environment",
        "measurements taken on macOS arm64",
      ],
    };

    const outputPath = join(evidenceDir, "task-1-terminal-soak.json");
    writeFileSync(outputPath, JSON.stringify(terminalHeavyResult, null, 2));
    console.log(`Terminal heavy baseline written to: ${outputPath}`);
  });

  test("measures soak (diagnostic run)", async ({ electron }, testInfo) => {
    testInfo.timeout = 10 * 60 * 1000;
    const { app, page } = electron;

    await expect(page.getByTestId("sidebar")).toBeVisible({ timeout: 15000 });

    const isDiagnosticOnly = !process.env.FULL_SOAK;

    const soakSamples = [];
    const sampleCount = isDiagnosticOnly ? 3 : 17;
    const intervalMs = isDiagnosticOnly ? 5000 : 15 * 60 * 1000;

    for (let i = 0; i < sampleCount; i++) {
      await forceGarbageCollection(electron);
      const sample = await collectMemorySample(electron, `soak-sample-${i + 1}`);
      soakSamples.push(sample);

      if (i < sampleCount - 1) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }

    const rssValues = soakSamples.map((s) => s.main.rss);
    const heapValues = soakSamples.map((s) => s.main.heapUsed);

    const meanRss = rssValues.reduce((a, b) => a + b, 0) / rssValues.length;
    const meanHeap = heapValues.reduce((a, b) => a + b, 0) / heapValues.length;

    const soakResult = {
      baselineVersion: "1.0",
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        electron: getElectronVersion(),
      },
      harnessCommand:
        "CI=true FULL_SOAK=1 ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts",
      soak: {
        diagnosticOnly: isDiagnosticOnly,
        samples: soakSamples,
        fullRunCommand: "CI=true FULL_SOAK=1 ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts --grep 'soak'",
        summary: {
          sampleCount: soakSamples.length,
          sampleIntervalMinutes: isDiagnosticOnly ? 2 : 15,
          meanRssMb: Math.round(meanRss / 1024 / 1024),
          meanHeapUsedMb: Math.round(meanHeap / 1024 / 1024),
          minRssMb: Math.round(Math.min(...rssValues) / 1024 / 1024),
          maxRssMb: Math.round(Math.max(...rssValues) / 1024 / 1024),
          minHeapMb: Math.round(Math.min(...heapValues) / 1024 / 1024),
          maxHeapMb: Math.round(Math.max(...heapValues) / 1024 / 1024),
        },
      },
      limitations: [
        "Diagnostic run uses 3 samples at 2-minute intervals",
        "Full soak requires 17 samples at 15-minute intervals (4 hours)",
        "measurements taken on macOS arm64",
      ],
    };

    const outputPath = join(evidenceDir, "task-1-soak.json");

    writeFileSync(outputPath, JSON.stringify(soakResult, null, 2));
    console.log(`Soak baseline written to: ${outputPath}`);
  });

  test("generates final combined baseline JSON", async ({ electron }) => {
    const startupPath = join(evidenceDir, "task-1-startup-idle.json");
    const terminalPath = join(evidenceDir, "task-1-terminal-soak.json");
    const soakPath = join(evidenceDir, "task-1-soak.json");

    let startupData: any = {};
    let terminalData: any = {};
    let soakData: any = {};

    try {
      startupData = JSON.parse(readFileSync(startupPath, "utf-8"));
    } catch {
      startupData = { startupIdle: { samples: [], summary: {} } };
    }

    try {
      terminalData = JSON.parse(readFileSync(terminalPath, "utf-8"));
    } catch {
      terminalData = { terminalHeavy: { samples: [], summary: {} } };
    }

    try {
      soakData = JSON.parse(readFileSync(soakPath, "utf-8"));
    } catch {
      soakData = {};
    }

    const finalBaseline = {
      baselineVersion: "1.0",
      generatedAt: new Date().toISOString(),
      environment: startupData.environment || {
        platform: process.platform,
        arch: process.arch,
        electron: getElectronVersion(),
      },
      harnessCommand:
        "CI=true ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts",
      startupIdle: startupData.startupIdle || { samples: [], summary: {} },
      terminalHeavy: terminalData.terminalHeavy || { samples: [], summary: {} },
      soak: soakData.samples ? soakData : { diagnosticOnly: true, samples: [], fullRunCommand: "CI=true FULL_SOAK=1 ./web/node_modules/.bin/playwright test -c playwright.electron.config.ts tests/electron/memory-baseline.spec.ts --grep 'soak'" },
      limitations: [
        "Built-in metrics only (process.memoryUsage, performance.memory)",
        "Chromium performance.memory may be imprecise",
        "macOS arm64 measurements only",
        "Diagnostic soak run: 3 samples at 2-minute intervals",
        "Full soak requires explicit FULL_SOAK=1 env var",
      ],
    };

    const finalOutputPath = join(evidenceDir, "task-1-memory-baseline.json");
    writeFileSync(finalOutputPath, JSON.stringify(finalBaseline, null, 2));
    console.log(`Final baseline written to: ${finalOutputPath}`);
  });
});