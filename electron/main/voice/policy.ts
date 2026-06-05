/**
 * Voice Policy Enforcement
 * Validates voice operations against config and security policies
 */

import type { OmniConfig } from "../config/types.js";
import { IpcError, IpcErrorCode } from "../../shared/errors.js";

export interface VoicePolicyCheckResult {
  allowed: boolean;
  code?: IpcErrorCode;
  message?: string;
}

export interface PendingConfirmAction {
  action: string;
  timestamp: number;
  payload?: unknown;
}

const PENDING_CONFIRM_TTL_MS = 30000;

let pendingConfirmAction: PendingConfirmAction | null = null;

export function checkVoicePolicy(
  omni: OmniConfig,
  operation: "start" | "sendAudio" | "sendText" | "sendMessage" | "stop"
): VoicePolicyCheckResult {
  if (!omni.enabled) {
    return {
      allowed: false,
      code: "bad_request",
      message: "Voice feature is disabled in configuration",
    };
  }

  if (omni.microphone_disabled && operation === "start") {
    return {
      allowed: false,
      code: "bad_request",
      message: "Microphone is disabled in configuration",
    };
  }

  if (operation === "start") {
    const hasApiKey =
      omni.dashscope_api_key !== null &&
      omni.dashscope_api_key !== undefined &&
      omni.dashscope_api_key.trim() !== "";

    if (!hasApiKey) {
      return {
        allowed: false,
        code: "bad_request",
        message: "DashScope API key is not configured",
      };
    }
  }

  return { allowed: true };
}

export function isVoiceEnabled(config: { omni: OmniConfig }): boolean {
  return config.omni.enabled === true;
}

export function isMicrophoneDisabled(config: {
  omni: OmniConfig;
}): boolean {
  return config.omni.microphone_disabled === true;
}

export function isApiKeyConfigured(config: {
  omni: OmniConfig;
}): boolean {
  const key = config.omni.dashscope_api_key;
  return key !== null && key !== undefined && key.trim() !== "";
}

export function canStoreRawAudio(config: {
  omni: OmniConfig;
}): boolean {
  return config.omni.store_raw_audio === true && config.omni.microphone_disabled === false;
}

export function setPendingConfirmAction(action: string, payload?: unknown): void {
  pendingConfirmAction = {
    action,
    timestamp: Date.now(),
    payload,
  };
}

export function getPendingConfirmAction(): PendingConfirmAction | null {
  if (!pendingConfirmAction) {
    return null;
  }

  const now = Date.now();
  if (now - pendingConfirmAction.timestamp > PENDING_CONFIRM_TTL_MS) {
    pendingConfirmAction = null;
    return null;
  }

  return pendingConfirmAction;
}

export function clearPendingConfirmAction(): void {
  pendingConfirmAction = null;
}

export function isDestructiveAction(action: string): boolean {
  const destructiveActions = [
    "deleteSession",
    "deleteWindow",
    "killProcess",
    "clearHistory",
    "disconnect",
  ];
  return destructiveActions.includes(action);
}

export function checkDestructiveActionConfirmation(
  action: string
): VoicePolicyCheckResult {
  if (!isDestructiveAction(action)) {
    return { allowed: true };
  }

  const pending = getPendingConfirmAction();
  if (!pending || pending.action !== action) {
    return {
      allowed: false,
      code: "bad_request",
      message: `Destructive action '${action}' requires confirmation first`,
    };
  }

  clearPendingConfirmAction();
  return { allowed: true };
}
