import { describe, it, expect } from "vitest"
import {
  isOmniClientMessage,
  isOmniServerEvent,
  isVoiceAudioFrameMessage,
  isVoiceTextMessage,
  isVoiceConfirmActionMessage,
  isVoiceCancelActionMessage,
  isVoiceStopListeningMessage,
  isVoiceStartListeningMessage,
  isVoiceStopResponseMessage,
  isVoiceSessionContextMessage,
  isVoiceConnectedEvent,
  isVoiceAudioDeltaEvent,
  isVoiceTranscriptDeltaEvent,
  isVoiceTranscriptDoneEvent,
  isVoiceTranscriptCorrectedEvent,
  isVoiceIntentReceivedEvent,
  isVoiceActionResultEvent,
  isVoiceAssistantMessageEvent,
  isVoiceAssistantDeltaEvent,
  isVoiceErrorEvent,
  isVoiceSessionTimeoutEvent,
  isVoiceTokenUsageEvent,
  isValidVoiceSkill,
  isValidFrontendRoute,
  isValidBackendRoute,
  FRONTEND_ROUTES,
  BACKEND_ROUTES,
  type OmniClientMessage,
  type OmniServerEvent,
  type FrontendRoute,
  type BackendRoute,
} from "./voiceTypes.js"
import voiceIntentsFixture from "./__fixtures__/voice-intents.json"

describe("voiceTypes", () => {
  describe("OmniClientMessage type guards", () => {
    it("recognizes all valid client message types", () => {
      const cases: Array<{ msg: unknown; check: (message: OmniClientMessage) => boolean }> = [
        {
          msg: { type: "audio_frame", pcm16Base64: "AUDIO_DATA", sampleRate: 16000 },
          check: isVoiceAudioFrameMessage,
        },
        { msg: { type: "confirm_action", confirmationId: "uuid-123" }, check: isVoiceConfirmActionMessage },
        { msg: { type: "text_message", text: "hello" }, check: isVoiceTextMessage },
        {
          msg: { type: "session_context", target: { targetName: "local", session: "main" } },
          check: isVoiceSessionContextMessage,
        },
        { msg: { type: "cancel_action", confirmationId: "uuid-123" }, check: isVoiceCancelActionMessage },
        { msg: { type: "stop_listening" }, check: isVoiceStopListeningMessage },
        { msg: { type: "start_listening" }, check: isVoiceStartListeningMessage },
        { msg: { type: "stop_response" }, check: isVoiceStopResponseMessage },
      ]

      for (const { msg, check } of cases) {
        expect(isOmniClientMessage(msg)).toBe(true)
        if (isOmniClientMessage(msg)) {
          expect(check(msg)).toBe(true)
        }
      }
    })

    it("rejects invalid client message types", () => {
      const msg = { type: "invalid_type" }
      expect(isOmniClientMessage(msg)).toBe(false)
    })

    it("rejects null and undefined", () => {
      expect(isOmniClientMessage(null)).toBe(false)
      expect(isOmniClientMessage(undefined)).toBe(false)
    })

    it("rejects non-objects", () => {
      expect(isOmniClientMessage("audio_frame")).toBe(false)
      expect(isOmniClientMessage(123)).toBe(false)
    })

    it("rejects server event types", () => {
      const msg = { type: "connected" }
      expect(isOmniClientMessage(msg)).toBe(false)
    })
  })

  describe("OmniServerEvent type guards", () => {
    it("recognizes all valid server event types", () => {
      const cases: Array<{ event: unknown; check: (value: OmniServerEvent) => boolean }> = [
        { event: { type: "connected" }, check: isVoiceConnectedEvent },
        {
          event: { type: "audio_delta", pcm16Base64: "AUDIO", sampleRate: 24000 },
          check: isVoiceAudioDeltaEvent,
        },
        { event: { type: "transcript_delta", text: "Hello" }, check: isVoiceTranscriptDeltaEvent },
        { event: { type: "transcript_done", text: "Hello world" }, check: isVoiceTranscriptDoneEvent },
        {
          event: { type: "transcript_corrected", text: "list sessions", source: "intent" },
          check: isVoiceTranscriptCorrectedEvent,
        },
        {
          event: {
            type: "intent_received",
            skill: "list_sessions",
            params: { target_name: "local" },
            confirmationRequired: false,
          },
          check: isVoiceIntentReceivedEvent,
        },
        { event: { type: "action_result", skill: "list_sessions", success: true }, check: isVoiceActionResultEvent },
        { event: { type: "assistant_message", text: "Done" }, check: isVoiceAssistantMessageEvent },
        { event: { type: "assistant_delta", text: "Don" }, check: isVoiceAssistantDeltaEvent },
        {
          event: { type: "error", code: "voice_disabled", message: "Voice is disabled" },
          check: isVoiceErrorEvent,
        },
        { event: { type: "session_timeout", remainingSeconds: 30 }, check: isVoiceSessionTimeoutEvent },
        {
          event: {
            type: "token_usage",
            usage: { inputTokens: 120, outputTokens: 35, totalTokens: 155 },
          },
          check: isVoiceTokenUsageEvent,
        },
      ]

      for (const { event, check } of cases) {
        expect(isOmniServerEvent(event)).toBe(true)
        if (isOmniServerEvent(event)) {
          expect(check(event)).toBe(true)
        }
      }
    })

    it("rejects invalid server event types", () => {
      const event = { type: "invalid_type" }
      expect(isOmniServerEvent(event)).toBe(false)
    })

    it("rejects null and undefined", () => {
      expect(isOmniServerEvent(null)).toBe(false)
      expect(isOmniServerEvent(undefined)).toBe(false)
    })

    it("rejects non-objects", () => {
      expect(isOmniServerEvent("connected")).toBe(false)
      expect(isOmniServerEvent(123)).toBe(false)
    })

    it("rejects client message types", () => {
      const event = { type: "audio_frame" }
      expect(isOmniServerEvent(event)).toBe(false)
    })
  })

  describe("VoiceSkill validation", () => {
    it("validates known skills", () => {
      const skills = [
        "navigate_frontend",
        "invoke_backend_route",
        "list_sessions",
        "create_session",
        "rename_session",
        "delete_session",
        "send_to_pane",
        "confirm_action",
        "cancel_action",
        "new_chat",
      ]

      for (const skill of skills) {
        expect(isValidVoiceSkill(skill)).toBe(true)
      }
    })

    it("rejects non-string types", () => {
      for (const value of [null, undefined, 123, {}]) {
        expect(isValidVoiceSkill(value)).toBe(false)
      }
    })
  })

  describe("FrontendRoute validation", () => {
    it("validates known frontend routes", () => {
      const routes = ["home", "settings", "projects", "connections", "session", "window", "pane", "stats", "ai_logs"]

      for (const route of routes) {
        expect(isValidFrontendRoute(route)).toBe(true)
      }
    })

    it("rejects unknown frontend routes", () => {
      for (const route of ["unknown", "admin"]) {
        expect(isValidFrontendRoute(route)).toBe(false)
      }
    })

    it("FRONTEND_ROUTES constant contains all 9 routes", () => {
      const routes = Object.values(FRONTEND_ROUTES)
      expect(routes.length).toBe(9)
    })
  })

  describe("BackendRoute validation", () => {
    it("validates known backend routes", () => {
      const routes = [
        "connections.list",
        "sessions.list",
        "sessions.create",
        "sessions.rename",
        "sessions.delete",
        "sessions.analyze",
        "windows.list",
        "windows.create",
        "windows.delete",
        "panes.list",
        "panes.split",
        "panes.delete",
        "projects.list",
        "projects.create",
        "projects.update",
        "projects.delete",
        "projects.launch",
        "projects.sync_from_tmux",
        "projects.generate_ai_html",
        "tmux_analysis.list",
        "tmux_analysis.cleanup",
        "ai_logs.list",
        "ai_logs.clear",
      ]

      for (const route of routes) {
        expect(isValidBackendRoute(route)).toBe(true)
      }
    })

    it("rejects unknown backend routes", () => {
      for (const route of ["sessions.kill", "admin.delete", "unknown.route"]) {
        expect(isValidBackendRoute(route)).toBe(false)
      }
    })

    it("BACKEND_ROUTES constant contains all 23 routes", () => {
      const routes = Object.values(BACKEND_ROUTES)
      expect(routes.length).toBe(23)
    })
  })

  describe("Fixture validation", () => {
    it("send_to_pane intent fixture is valid", () => {
      const intent = voiceIntentsFixture.send_to_pane_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(isVoiceIntentReceivedEvent(intent)).toBe(true)
        expect(intent.skill).toBe("send_to_pane")
        expect(intent.confirmationRequired).toBe(true)
        expect(intent.confirmationId).toBeDefined()
      }
    })

    it("delete_session intent fixture is valid", () => {
      const intent = voiceIntentsFixture.delete_session_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(isVoiceIntentReceivedEvent(intent)).toBe(true)
        expect(intent.skill).toBe("delete_session")
        expect(intent.confirmationRequired).toBe(true)
      }
    })

    it("list_sessions intent fixture is valid and safe", () => {
      const intent = voiceIntentsFixture.list_sessions_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(isVoiceIntentReceivedEvent(intent)).toBe(true)
        if (isVoiceIntentReceivedEvent(intent)) {
          expect(intent.skill).toBe("list_sessions")
          expect(intent.confirmationRequired).toBe(false)
          expect(intent.confirmationId).toBeUndefined()
        }
      }
    })

    it("navigate_frontend intent fixture is valid", () => {
      const intent = voiceIntentsFixture.navigate_frontend_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(isVoiceIntentReceivedEvent(intent)).toBe(true)
        expect(intent.skill).toBe("navigate_frontend")
        expect(intent.confirmationRequired).toBe(false)
        expect(intent.params.route).toBe("settings")
        expect(isValidFrontendRoute(intent.params.route)).toBe(true)
      }
    })

    it("unknown skill intent fixture has skill as string", () => {
      const intent = voiceIntentsFixture.unknown_skill_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(intent.skill).toBe("run_arbitrary_shell")
        expect(isValidVoiceSkill(intent.skill)).toBe(true)
      }
    })

    it("invalid route intent fixture has route outside allowlist", () => {
      const intent = voiceIntentsFixture.invalid_route_intent
      expect(isOmniServerEvent(intent)).toBe(true)
      if (isOmniServerEvent(intent)) {
        expect(intent.skill).toBe("invoke_backend_route")
        expect(intent.params.route_id).toBe("sessions.kill")
        expect(isValidBackendRoute(intent.params.route_id)).toBe(false)
      }
    })
  })

  describe("Type narrowing", () => {
    it("narrows OmniClientMessage union correctly", () => {
      const messages: OmniClientMessage[] = [
        { type: "audio_frame", pcm16Base64: "AUDIO", sampleRate: 16000 },
        { type: "session_context", target: { targetName: "local", session: "main" } },
        { type: "confirm_action", confirmationId: "uuid-1" },
        { type: "cancel_action", confirmationId: "uuid-2" },
        { type: "stop_listening" },
        { type: "start_listening" },
      ]

      for (const msg of messages) {
        expect(isOmniClientMessage(msg)).toBe(true)

        if (isVoiceAudioFrameMessage(msg)) {
          expect(msg.pcm16Base64).toBeDefined()
          expect(msg.sampleRate).toBeGreaterThan(0)
        } else if (isVoiceSessionContextMessage(msg)) {
          expect(msg.target.targetName).toBe("local")
        } else if (isVoiceConfirmActionMessage(msg)) {
          expect(msg.confirmationId).toBeDefined()
        } else if (isVoiceCancelActionMessage(msg)) {
          expect(msg.confirmationId).toBeDefined()
        } else if (isVoiceStopListeningMessage(msg)) {
          expect(msg.type).toBe("stop_listening")
        } else if (isVoiceStartListeningMessage(msg)) {
          expect(msg.type).toBe("start_listening")
        }
      }
    })

    it("narrows OmniServerEvent union correctly", () => {
      const events: OmniServerEvent[] = [
        { type: "connected" },
        { type: "audio_delta", pcm16Base64: "AUDIO", sampleRate: 24000 },
        { type: "transcript_delta", text: "Hello" },
        { type: "transcript_done", text: "Hello world" },
        {
          type: "intent_received",
          skill: "list_sessions",
          params: {},
          confirmationRequired: false,
        },
        { type: "action_result", skill: "list_sessions", success: true },
        { type: "assistant_delta", text: "Don" },
        { type: "error", code: "voice_disabled", message: "Voice is disabled" },
        { type: "session_timeout", remainingSeconds: 30 },
        { type: "token_usage", usage: { inputTokens: 120, outputTokens: 35, totalTokens: 155 } },
      ]

      for (const event of events) {
        expect(isOmniServerEvent(event)).toBe(true)

        if (isVoiceConnectedEvent(event)) {
          expect(event.type).toBe("connected")
        } else if (isVoiceAudioDeltaEvent(event)) {
          expect(event.pcm16Base64).toBeDefined()
        } else if (isVoiceTranscriptDeltaEvent(event)) {
          expect(event.text).toBeDefined()
        } else if (isVoiceTranscriptDoneEvent(event)) {
          expect(event.text).toBeDefined()
        } else if (isVoiceIntentReceivedEvent(event)) {
          expect(event.skill).toBeDefined()
          expect(event.confirmationRequired).toBeDefined()
        } else if (isVoiceActionResultEvent(event)) {
          expect(event.success).toBeDefined()
        } else if (isVoiceErrorEvent(event)) {
          expect(event.code).toBeDefined()
          expect(event.message).toBeDefined()
        } else if (isVoiceSessionTimeoutEvent(event)) {
          expect(event.remainingSeconds).toBeGreaterThan(0)
        } else if (isVoiceTokenUsageEvent(event)) {
          expect(event.usage.totalTokens).toBeGreaterThan(0)
        }
      }
    })
  })
})
