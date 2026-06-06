/**
 * Zod Validators for IPC Messages
 * Runtime validation for IPC payloads and responses
 */

import { z } from "zod";

/**
 * Error Code Schema
 */
export const IpcErrorCodeSchema = z.enum([
  "unauthorized",
  "not_found",
  "bad_request",
  "conflict",
  "internal_error",
  "tmux_not_found",
  "ssh_key_unreadable",
  "ssh_unknown_host",
  "not_implemented",
]);

/**
 * Error Payload Schema
 */
export const IpcErrorPayloadSchema = z.object({
  code: IpcErrorCodeSchema,
  message: z.string(),
});

/**
 * Error Response Schema
 */
export const IpcErrorResponseSchema = z.object({
  error: IpcErrorPayloadSchema,
});

/**
 * IpcResult Schema - for handlers that return wrapped results
 */
export function ipcResultSchema<T extends z.ZodType>(dataSchema: T) {
  return z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), data: dataSchema }),
    z.object({ ok: z.literal(false), error: IpcErrorPayloadSchema }),
  ]);
}

/**
 * Terminal Client Message Schemas
 */
export const TerminalInputSchema = z.object({
  type: z.literal("input"),
  data: z.string(),
});

export const TerminalResizeSchema = z.object({
  type: z.literal("resize"),
  cols: z.number().int().positive(),
  rows: z.number().int().positive(),
});

export const TerminalCloseSchema = z.object({
  type: z.literal("close"),
});

export const TerminalClientMessageSchema = z.discriminatedUnion("type", [
  TerminalInputSchema,
  TerminalResizeSchema,
  TerminalCloseSchema,
]);

/**
 * Terminal Server Message Schemas
 */
export const TerminalOutputSchema = z.object({
  type: z.literal("output"),
  data: z.string(),
});

export const TerminalStatusSchema = z.object({
  type: z.literal("status"),
  status: z.string(),
});

export const TerminalErrorSchema = z.object({
  type: z.literal("error"),
  error: IpcErrorPayloadSchema,
});

export const TerminalServerCloseSchema = z.object({
  type: z.literal("close"),
});

export const TerminalServerMessageSchema = z.discriminatedUnion("type", [
  TerminalOutputSchema,
  TerminalStatusSchema,
  TerminalErrorSchema,
  TerminalServerCloseSchema,
]);

/**
 * Connection Config Schema
 */
export const ConnectionConfigSchema = z.object({
  name: z.string().min(1, "Connection name is required"),
  type: z.string(),
  host: z.string().optional(),
  port: z.number().int().positive().optional(),
  user: z.string().optional(),
  privateKeyPath: z.string().optional(),
  knownHostsPath: z.string().optional(),
});

/**
 * App Config Schema (sanitized - no raw secrets exposed to renderer)
 */
export const ServerConfigSchema = z.object({
  bind: z.string(),
});

export const AuthConfigSchema = z.object({
  token: z.string(),
  tokenConfigured: z.boolean().optional(),
});

export const TmuxConfigSchema = z.object({
  path: z.string(),
});

export const UIConfigSchema = z.object({
  theme: z.string(),
  windowTheme: z.string(),
  uiScaleStep: z.number(),
  terminalFontSize: z.number(),
  terminalFontWeight: z.string(),
});

export const IntelligenceProviderConfigSchema = z.object({
  name: z.string(),
  provider: z.string(),
  model: z.string(),
  baseURL: z.string().optional(),
  apiKeyConfigured: z.boolean().optional(),
  apiKey: z.string().optional(), // Only exposed to renderer if explicitly allowed
});

export const IntelligenceConfigSchema = z.object({
  enabled: z.boolean(),
  activeProvider: z.string().optional(),
  providers: z.array(IntelligenceProviderConfigSchema),
  maxBytes: z.number(),
  timeoutSec: z.number(),
  minSessionIntervalSec: z.number(),
  maxConcurrency: z.number(),
  cacheTTLSec: z.number(),
});

export const OmniConfigSchema = z.object({
  enabled: z.boolean(),
  provider: z.string(),
  model: z.string(),
  apiKeyConfigured: z.boolean().optional(),
  apiKey: z.string().optional(),
  baseURL: z.string().optional(),
});

export const AppConfigSchema = z.object({
  schemaVersion: z.number().int(),
  path: z.string(),
  server: ServerConfigSchema,
  auth: AuthConfigSchema,
  tmux: TmuxConfigSchema,
  connections: z.array(ConnectionConfigSchema),
  ui: UIConfigSchema,
  intelligence: IntelligenceConfigSchema.optional(),
  omni: OmniConfigSchema.optional(),
});

/**
 * Compile-time tests: Verify validators match types
 * If these compile, the zod schemas align with the TypeScript types
 */
import type { IpcErrorCode, IpcErrorPayload } from "./errors.js";
import type { ConnectionConfig, AppConfig } from "./types.js";
import type { TerminalClientMessage, TerminalServerMessage } from "./ipc.js";

type _AssertErrorCodeSchema = z.infer<typeof IpcErrorCodeSchema> extends IpcErrorCode ? true : never;
type _AssertErrorPayloadSchema = z.infer<typeof IpcErrorPayloadSchema> extends IpcErrorPayload ? true : never;
type _AssertConnectionConfigSchema = z.infer<typeof ConnectionConfigSchema> extends ConnectionConfig ? true : never;
type _AssertAppConfigSchema = z.infer<typeof AppConfigSchema> extends AppConfig ? true : never;
type _AssertClientMessageSchema = z.infer<typeof TerminalClientMessageSchema> extends TerminalClientMessage ? true : never;
type _AssertServerMessageSchema = z.infer<typeof TerminalServerMessageSchema> extends TerminalServerMessage ? true : never;