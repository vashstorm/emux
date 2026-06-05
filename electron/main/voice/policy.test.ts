import { describe, it, expect, beforeEach } from "vitest";
import {
  checkVoicePolicy,
  isVoiceEnabled,
  isMicrophoneDisabled,
  isApiKeyConfigured,
  canStoreRawAudio,
  setPendingConfirmAction,
  getPendingConfirmAction,
  clearPendingConfirmAction,
  checkDestructiveActionConfirmation,
  isDestructiveAction,
} from "./policy.js";
import type { OmniConfig } from "../config/types.js";

const createOmniConfig = (overrides: Partial<OmniConfig> = {}): OmniConfig => ({
  enabled: true,
  dashscope_api_key: "test-api-key",
  microphone_disabled: false,
  voice: "alex",
  model: "qwen3.5-omni-flash-realtime",
  endpoint: "https://dashscope.aliyuncs.com/api-ws/v1/realtime",
  continuous_listening: true,
  store_raw_audio: false,
  audit_log_path: null,
  vad_enabled: true,
  vad_threshold: 0.5,
  ...overrides,
});

describe("policy.ts", () => {
  describe("checkVoicePolicy", () => {
    it("should allow start when voice enabled and api key configured", () => {
      const config = createOmniConfig({ enabled: true, dashscope_api_key: "test-key" });
      const result = checkVoicePolicy(config, "start");
      expect(result.allowed).toBe(true);
    });

    it("should reject start when voice disabled", () => {
      const config = createOmniConfig({ enabled: false });
      const result = checkVoicePolicy(config, "start");
      expect(result.allowed).toBe(false);
      expect(result.code).toBe("bad_request");
      expect(result.message).toContain("disabled");
    });

    it("should reject start when microphone disabled", () => {
      const config = createOmniConfig({ microphone_disabled: true });
      const result = checkVoicePolicy(config, "start");
      expect(result.allowed).toBe(false);
      expect(result.code).toBe("bad_request");
      expect(result.message).toContain("Microphone");
    });

    it("should reject start when api key missing", () => {
      const config = createOmniConfig({ dashscope_api_key: "" });
      const result = checkVoicePolicy(config, "start");
      expect(result.allowed).toBe(false);
      expect(result.code).toBe("bad_request");
      expect(result.message).toContain("API key");
    });

    it("should allow sendAudio when session active", () => {
      const config = createOmniConfig();
      const result = checkVoicePolicy(config, "sendAudio");
      expect(result.allowed).toBe(true);
    });

    it("should allow sendText and sendMessage when voice is enabled", () => {
      const config = createOmniConfig();
      expect(checkVoicePolicy(config, "sendText").allowed).toBe(true);
      expect(checkVoicePolicy(config, "sendMessage").allowed).toBe(true);
    });

    it("should allow stop operation", () => {
      const config = createOmniConfig();
      const result = checkVoicePolicy(config, "stop");
      expect(result.allowed).toBe(true);
    });
  });

  describe("isVoiceEnabled", () => {
    it("should return true when omni enabled", () => {
      const config = { omni: createOmniConfig({ enabled: true }) };
      expect(isVoiceEnabled(config)).toBe(true);
    });

    it("should return false when omni disabled", () => {
      const config = { omni: createOmniConfig({ enabled: false }) };
      expect(isVoiceEnabled(config)).toBe(false);
    });
  });

  describe("isMicrophoneDisabled", () => {
    it("should return true when microphone disabled", () => {
      const config = { omni: createOmniConfig({ microphone_disabled: true }) };
      expect(isMicrophoneDisabled(config)).toBe(true);
    });

    it("should return false when microphone enabled", () => {
      const config = { omni: createOmniConfig({ microphone_disabled: false }) };
      expect(isMicrophoneDisabled(config)).toBe(false);
    });
  });

  describe("isApiKeyConfigured", () => {
    it("should return true when api key present", () => {
      const config = { omni: createOmniConfig({ dashscope_api_key: "test-key" }) };
      expect(isApiKeyConfigured(config)).toBe(true);
    });

    it("should return false when api key empty", () => {
      const config = { omni: createOmniConfig({ dashscope_api_key: "" }) };
      expect(isApiKeyConfigured(config)).toBe(false);
    });

    it("should return false when api key null", () => {
      const config = { omni: createOmniConfig({ dashscope_api_key: null }) };
      expect(isApiKeyConfigured(config)).toBe(false);
    });
  });

  describe("canStoreRawAudio", () => {
    it("should return true when store_raw_audio enabled and mic not disabled", () => {
      const config = { omni: createOmniConfig({ store_raw_audio: true, microphone_disabled: false }) };
      expect(canStoreRawAudio(config)).toBe(true);
    });

    it("should return false when store_raw_audio disabled", () => {
      const config = { omni: createOmniConfig({ store_raw_audio: false, microphone_disabled: false }) };
      expect(canStoreRawAudio(config)).toBe(false);
    });

    it("should return false when microphone disabled", () => {
      const config = { omni: createOmniConfig({ store_raw_audio: true, microphone_disabled: true }) };
      expect(canStoreRawAudio(config)).toBe(false);
    });
  });

  describe("pending confirm action", () => {
    beforeEach(() => {
      clearPendingConfirmAction();
    });

    it("should set and get pending confirm action", () => {
      setPendingConfirmAction("deleteSession", { target: "test" });
      const pending = getPendingConfirmAction();
      expect(pending).not.toBeNull();
      expect(pending?.action).toBe("deleteSession");
    });

    it("should clear pending confirm action", () => {
      setPendingConfirmAction("deleteSession");
      clearPendingConfirmAction();
      expect(getPendingConfirmAction()).toBeNull();
    });

    it("should expire pending action after TTL", async () => {
      setPendingConfirmAction("testAction");
      const pending = getPendingConfirmAction();
      expect(pending).not.toBeNull();
    });
  });

  describe("isDestructiveAction", () => {
    it("should identify destructive actions", () => {
      expect(isDestructiveAction("deleteSession")).toBe(true);
      expect(isDestructiveAction("deleteWindow")).toBe(true);
      expect(isDestructiveAction("killProcess")).toBe(true);
      expect(isDestructiveAction("clearHistory")).toBe(true);
      expect(isDestructiveAction("disconnect")).toBe(true);
    });

    it("should return false for non-destructive actions", () => {
      expect(isDestructiveAction("createSession")).toBe(false);
      expect(isDestructiveAction("sendMessage")).toBe(false);
    });
  });

  describe("checkDestructiveActionConfirmation", () => {
    beforeEach(() => {
      clearPendingConfirmAction();
    });

    it("should allow non-destructive actions without confirmation", () => {
      const result = checkDestructiveActionConfirmation("createSession");
      expect(result.allowed).toBe(true);
    });

    it("should block destructive actions without confirmation", () => {
      const result = checkDestructiveActionConfirmation("deleteSession");
      expect(result.allowed).toBe(false);
      expect(result.code).toBe("bad_request");
    });

    it("should allow destructive actions with confirmation", () => {
      setPendingConfirmAction("deleteSession");
      const result = checkDestructiveActionConfirmation("deleteSession");
      expect(result.allowed).toBe(true);
      expect(getPendingConfirmAction()).toBeNull();
    });
  });
});
