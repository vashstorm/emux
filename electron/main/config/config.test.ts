/**
 * Config Module Tests
 * Verifies TypeScript config behavior
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as crypto from "crypto";
import { validateAuth, validatePath, validateOmni, isLocalhostBind, ConfigError, ConfigErrorCode } from "./validation.js";
import { normalizeConfig } from "./validation.js";
import { defaultConfig, defaultBind, defaultTheme, defaultOmniModel, defaultOmniEndpoint, defaultKnownHostsPath } from "./defaults.js";
import { loadConfig, expandUserPath, resolveBasePath, preserveSecretFields, validateFullConfig } from "./store.js";
import { parseJsonc, isValidJsonc, stripJsoncComments } from "./jsonc.js";
import type { Config } from "./types.js";

describe("Config Validation", () => {
  describe("validateAuth", () => {
    it("allows localhost bind without token", () => {
      const config = defaultConfig();
      config.server.bind = "127.0.0.1:7331";
      config.auth.token = "";

      expect(() => validateAuth(config)).not.toThrow();
    });

    it("allows localhost bind with token", () => {
      const config = defaultConfig();
      config.server.bind = "localhost:7331";
      config.auth.token = "some-token";

      expect(() => validateAuth(config)).not.toThrow();
    });

    it("allows [::1] without token", () => {
      const config = defaultConfig();
      config.server.bind = "[::1]:7331";
      config.auth.token = "";

      expect(() => validateAuth(config)).not.toThrow();
    });

    it("rejects non-localhost bind without token", () => {
      const config = defaultConfig();
      config.server.bind = "0.0.0.0:7331";
      config.auth.token = "";

      expect(() => validateAuth(config)).toThrow(ConfigError);
      expect(() => validateAuth(config)).toThrow("auth token is required for non-localhost bind address");
    });

    it("allows non-localhost bind with token", () => {
      const config = defaultConfig();
      config.server.bind = "0.0.0.0:7331";
      config.auth.token = "some-token";

      expect(() => validateAuth(config)).not.toThrow();
    });
  });

  describe("validatePath", () => {
    it("accepts non-empty path", () => {
      const config = defaultConfig();
      config.path = ".";

      expect(() => validatePath(config)).not.toThrow();
    });

    it("rejects empty path", () => {
      const config = defaultConfig();
      config.path = "";

      expect(() => validatePath(config)).toThrow(ConfigError);
      expect(() => validatePath(config)).toThrow("path is empty or missing");
    });

    it("rejects whitespace-only path", () => {
      const config = defaultConfig();
      config.path = "   ";

      expect(() => validatePath(config)).toThrow(ConfigError);
    });
  });

  describe("validateOmni", () => {
    it("accepts valid omni config", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.model = "qwen3.5-omni-flash-realtime";
      config.omni.endpoint = "wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime";

      expect(() => validateOmni(config)).not.toThrow();
    });

    it("rejects invalid model", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.model = "invalid-model";

      expect(() => validateOmni(config)).toThrow(ConfigError);
      expect(() => validateOmni(config)).toThrow("invalid voice model");
    });

    it("rejects non-wss endpoint", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.model = "qwen3.5-omni-flash-realtime";
      config.omni.endpoint = "https://dashscope.aliyuncs.com/api-ws/v1/realtime";

      expect(() => validateOmni(config)).toThrow(ConfigError);
      expect(() => validateOmni(config)).toThrow("invalid voice endpoint");
    });

    it("rejects localhost endpoint", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.model = "qwen3.5-omni-flash-realtime";
      config.omni.endpoint = "wss://localhost/api-ws/v1/realtime";

      expect(() => validateOmni(config)).toThrow(ConfigError);
    });

    it("rejects enabled omni without api key", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = null;

      expect(() => validateOmni(config)).toThrow(ConfigError);
      expect(() => validateOmni(config)).toThrow("dashscope API key is required");
    });

    it("accepts valid voice name", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.voice = "Cherry_01";

      expect(() => validateOmni(config)).not.toThrow();
    });

    it("rejects invalid voice name with special chars", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.voice = "bad voice!";

      expect(() => validateOmni(config)).toThrow(ConfigError);
      expect(() => validateOmni(config)).toThrow("invalid voice name");
    });

    it("rejects voice name exceeding max length", () => {
      const config = defaultConfig();
      config.omni.enabled = true;
      config.omni.dashscope_api_key = "test-key";
      config.omni.voice = "a".repeat(65);

      expect(() => validateOmni(config)).toThrow(ConfigError);
    });
  });

  describe("isLocalhostBind", () => {
    it("detects IPv4 localhost", () => {
      expect(isLocalhostBind("127.0.0.1:7331")).toBe(true);
    });

    it("detects hostname localhost", () => {
      expect(isLocalhostBind("localhost:7331")).toBe(true);
      expect(isLocalhostBind("LOCALHOST:7331")).toBe(true);
    });

    it("detects IPv6 localhost", () => {
      expect(isLocalhostBind("[::1]:7331")).toBe(true);
    });

    it("rejects non-localhost addresses", () => {
      expect(isLocalhostBind("0.0.0.0:7331")).toBe(false);
      expect(isLocalhostBind("192.168.1.1:7331")).toBe(false);
    });
  });
});

describe("Config Normalization", () => {
  it("generates random ID for empty connection id", () => {
    const config = defaultConfig();
    config.connections = [{ id: "", connection_type: "local", host: "", port: 0, user: "", private_key_path: "", known_hosts_path: "" }];

    const normalized = normalizeConfig(config);

    expect(normalized.connections[0].id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("sets default known_hosts_path for SSH", () => {
    const config = defaultConfig();
    config.connections = [{ id: "test", connection_type: "ssh", host: "example.com", port: 22, user: "user", private_key_path: "", known_hosts_path: "" }];

    const normalized = normalizeConfig(config);

    expect(normalized.connections[0].known_hosts_path).toBe(defaultKnownHostsPath());
  });

  it("clamps font_size to valid range", () => {
    const config = defaultConfig();
    config.ui.font_size = 0;

    const normalized = normalizeConfig(config);

    expect(normalized.ui.font_size).toBe(16);

    config.ui.font_size = 100;
    const normalized2 = normalizeConfig(config);
    expect(normalized2.ui.font_size).toBe(24);
  });

  it("sets window_theme from theme if empty", () => {
    const config = defaultConfig();
    config.ui.window_theme = "";

    const normalized = normalizeConfig(config);

    expect(normalized.ui.window_theme).toBe(config.ui.theme);
  });

  it("migrates legacy intelligence provider", () => {
    const config = defaultConfig();
    config.intelligence.provider = "openai";
    config.intelligence.model = "gpt-4";
    config.intelligence.api_key = "secret-key";
    config.intelligence.base_url = "https://api.openai.com/v1";

    const normalized = normalizeConfig(config);

    expect(normalized.intelligence.providers).toHaveLength(1);
    expect(normalized.intelligence.providers[0].name).toBe("openai");
    expect(normalized.intelligence.providers[0].api_key).toBe("secret-key");
    expect(normalized.intelligence.active_provider).toBe("openai");
  });

  it("clamps vad_threshold to 0-1", () => {
    const config = defaultConfig();
    config.omni.vad_threshold = 1.5;

    const normalized = normalizeConfig(config);
    expect(normalized.omni.vad_threshold).toBe(1);

    config.omni.vad_threshold = -0.5;
    const normalized2 = normalizeConfig(config);
    expect(normalized2.omni.vad_threshold).toBe(0);
  });
});

describe("JSONC Parsing", () => {
  it("parses JSON with comments", () => {
    const input = `{
      // This is a comment
      "key": "value"
    }`;

    const result = parseJsonc(input) as Record<string, string>;
    expect(result.key).toBe("value");
  });

  it("parses multi-line comments", () => {
    const input = `{
      /* multi
      line */
      "key": "value"
    }`;

    const result = parseJsonc(input) as Record<string, string>;
    expect(result.key).toBe("value");
  });

  it("handles trailing commas", () => {
    const input = `{
      "key": "value",
    }`;

    const result = parseJsonc(input) as Record<string, string>;
    expect(result.key).toBe("value");
  });

  it("preserves strings with slashes", () => {
    const input = `{"url": "https://example.com" // comment
}`;

    const result = parseJsonc(input) as Record<string, string>;
    expect(result.url).toBe("https://example.com");
  });

  it("handles empty input", () => {
    expect(parseJsonc("")).toBeNull();
  });

  it("validates JSONC correctly", () => {
    expect(isValidJsonc('{"key": "value"}')).toBe(true);
    expect(isValidJsonc('{"key": // comment')).toBe(false);
  });

  it("strips comments to get raw JSON", () => {
    const input = `{
      // comment
      "key": "value"
    }`;

    const result = stripJsoncComments(input);
    expect(result).toBe('{"key":"value"}');
  });
});

describe("Config Store", () => {
  const testDir = path.join(os.tmpdir(), `emux-config-test-${Date.now()}`);

  beforeEach(() => {
    fs.mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    // Clean up test files
    try {
      const files = fs.readdirSync(testDir);
      for (const file of files) {
        fs.unlinkSync(path.join(testDir, file));
      }
      fs.rmdirSync(testDir);
    } catch {
      // Ignore cleanup errors
    }
  });

  it("loads existing config file", async () => {
    const configPath = path.join(testDir, "config.jsonc");
    fs.writeFileSync(configPath, JSON.stringify({
      schemaVersion: 1,
      server: { bind: "0.0.0.0:7331" },
      auth: { token: "test-token" },
    }, null, 2));

    const store = await loadConfig(configPath);

    expect(store.getPath()).toBe(configPath);
    expect(store.snapshot().server.bind).toBe("0.0.0.0:7331");
  });

  it("loads camelCase config file and converts to snake_case", async () => {
    const configPath = path.join(testDir, "camel-config.jsonc");
    fs.writeFileSync(configPath, JSON.stringify({
      schemaVersion: 1,
      ui: {
        theme: "light",
        windowTheme: "light",
        fontSize: 20,
        terminalFontSize: 18,
        terminalFontWeight: "bold",
      },
      omni: {
        enabled: true,
        dashscopeApiKey: "sk-test-key",
        microphoneDisabled: true,
        model: "qwen3.5-omni-plus-realtime",
        continuousListening: false,
        storeRawAudio: true,
        vadEnabled: false,
        vadThreshold: 0.8,
      },
      intelligence: {
        enabled: true,
        maxBytes: 50000,
        timeoutSec: 15,
        minSessionIntervalSec: 120,
        maxConcurrency: 5,
        cacheTTLSec: 600,
      },
      logs: {
        level: "debug",
        rotationSizeBytes: 20971520,
        retentionDays: 30,
      },
      connections: [
        {
          id: "test-conn",
          type: "ssh",
          privateKeyPath: "~/.ssh/test_key",
          knownHostsPath: "~/.ssh/test_known_hosts",
        },
      ],
    }, null, 2));

    const store = await loadConfig(configPath);
    const cfg = store.snapshot();

    expect(cfg.ui.theme).toBe("light");
    expect(cfg.ui.window_theme).toBe("light");
    expect(cfg.ui.font_size).toBe(20);
    expect(cfg.ui.terminal_font_size).toBe(18);
    expect(cfg.ui.terminal_font_weight).toBe("bold");

    expect(cfg.omni.enabled).toBe(true);
    expect(cfg.omni.dashscope_api_key).toBe("sk-test-key");
    expect(cfg.omni.microphone_disabled).toBe(true);
    expect(cfg.omni.model).toBe("qwen3.5-omni-plus-realtime");
    expect(cfg.omni.continuous_listening).toBe(false);
    expect(cfg.omni.store_raw_audio).toBe(true);
    expect(cfg.omni.vad_enabled).toBe(false);
    expect(cfg.omni.vad_threshold).toBe(0.8);

    expect(cfg.intelligence.max_bytes).toBe(50000);
    expect(cfg.intelligence.timeout_sec).toBe(15);
    expect(cfg.intelligence.min_session_interval_sec).toBe(120);
    expect(cfg.intelligence.max_concurrency).toBe(5);
    expect(cfg.intelligence.cache_ttl_sec).toBe(600);

    expect(cfg.logs.level).toBe("debug");
    expect(cfg.logs.rotation_size_bytes).toBe(20971520);
    expect(cfg.logs.retention_days).toBe(30);

    expect(cfg.connections).toHaveLength(1);
    expect(cfg.connections[0]!.connection_type).toBe("ssh");
    expect(cfg.connections[0]!.private_key_path).toBe("~/.ssh/test_key");
    expect(cfg.connections[0]!.known_hosts_path).toBe("~/.ssh/test_known_hosts");
  });

  it("creates default config on first launch", async () => {
    const uniqueId = crypto.randomUUID();
    const configPath = path.resolve(testDir, `new-config-${uniqueId}.jsonc`);
    if (fs.existsSync(configPath)) {
      fs.unlinkSync(configPath);
    }
    expect(fs.existsSync(configPath)).toBe(false);

    try {
      const store = await loadConfig(configPath);
      const exists = fs.existsSync(configPath);
      expect(exists).toBe(true);
      expect(store.snapshot().schema_version).toBe(1);
      expect(store.snapshot().server.bind).toBe("127.0.0.1:7331");
    } catch (err) {
      console.log("DEBUG: loadConfig failed:", err);
      console.log("DEBUG: configPath exists after error:", fs.existsSync(configPath));
      throw err;
    }
  });

  it("detects config modification conflict", async () => {
    const configPath = path.join(testDir, "conflict-test.jsonc");
    fs.writeFileSync(configPath, JSON.stringify(defaultConfig(), null, 2));

    const store = await loadConfig(configPath);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    fs.writeFileSync(configPath, JSON.stringify({ ...defaultConfig(), path: "modified" }, null, 2));

    await expect(store.replace(defaultConfig())).rejects.toThrow(ConfigError);
  });
});

describe("Secret Preservation", () => {
  it("preserves auth token when payload token is empty", () => {
    const current: Config = {
      ...defaultConfig(),
      auth: { token: "existing-token" },
    };

    const payload: Config = {
      ...defaultConfig(),
      auth: { token: "" },
    };

    preserveSecretFields(current, payload);

    expect(payload.auth.token).toBe("existing-token");
  });

  it("preserves omni api key when payload key is empty", () => {
    const current: Config = {
      ...defaultConfig(),
      omni: { ...defaultConfig().omni, dashscope_api_key: "sk-existing" },
    };

    const payload: Config = {
      ...defaultConfig(),
      omni: { ...defaultConfig().omni, dashscope_api_key: "" },
    };

    preserveSecretFields(current, payload);

    expect(payload.omni.dashscope_api_key).toBe("sk-existing");
  });

  it("preserves provider api keys by name matching", () => {
    const current: Config = {
      ...defaultConfig(),
      intelligence: {
        ...defaultConfig().intelligence,
        providers: [
          { name: "openai", provider: "openai", model: "gpt-4", api_key: "sk-openai", base_url: "" },
          { name: "anthropic", provider: "anthropic", model: "claude", api_key: "sk-anthropic", base_url: "" },
        ],
      },
    };

    const payload: Config = {
      ...defaultConfig(),
      intelligence: {
        ...defaultConfig().intelligence,
        providers: [
          { name: "openai", provider: "openai", model: "gpt-4", api_key: "", base_url: "" },
        ],
      },
    };

    preserveSecretFields(current, payload);

    expect(payload.intelligence.providers[0].api_key).toBe("sk-openai");
  });
});

describe("Path Resolution", () => {
  it("expands user path correctly", () => {
    const home = os.homedir();
    expect(expandUserPath("~/test")).toBe(path.join(home, "test"));
    expect(expandUserPath("~/")).toBe(home);
    expect(expandUserPath("/absolute/path")).toBe("/absolute/path");
    expect(expandUserPath("relative/path")).toBe("relative/path");
  });

  it("resolves base path relative to config file", () => {
    const configPath = "/home/user/project/config.jsonc";

    expect(resolveBasePath("runtime", configPath)).toBe("/home/user/project/runtime");
    expect(resolveBasePath(".", configPath)).toBe("/home/user/project");
    expect(resolveBasePath("~/data", configPath)).toBe(path.join(os.homedir(), "data"));
  });
});

describe("Full Config Validation", () => {
  it("runs all validations", () => {
    const config = defaultConfig();
    config.server.bind = "0.0.0.0:7331";
    config.auth.token = "token";
    config.path = ".";

    expect(() => validateFullConfig(config)).not.toThrow();
  });

  it("fails on first validation error", () => {
    const config = defaultConfig();
    config.server.bind = "0.0.0.0:7331";
    config.auth.token = "";
    config.path = "";

    expect(() => validateFullConfig(config)).toThrow();
  });
});

describe("Default Values", () => {
  it("matches TypeScript defaults", () => {
    const config = defaultConfig();

    expect(config.schema_version).toBe(1);
    expect(config.path).toBe(".");
    expect(config.server.bind).toBe("127.0.0.1:7331");
    expect(config.tmux.path).toBe("tmux");
    expect(config.ui.theme).toBe("dark");
    expect(config.ui.font_size).toBe(16);
    expect(config.ui.terminal_font_size).toBe(14);
    expect(config.intelligence.max_bytes).toBe(20_000);
    expect(config.intelligence.timeout_sec).toBe(8);
    expect(config.logs.level).toBe("info");
    expect(config.omni.model).toBe("qwen3.5-omni-flash-realtime");
    expect(config.omni.endpoint).toBe("wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime");
    expect(config.omni.vad_enabled).toBe(true);
    expect(config.omni.vad_threshold).toBe(0.5);
  });
});
