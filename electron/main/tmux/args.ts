import {
  SESSION_FORMAT,
  WINDOW_FORMAT,
  PANE_FORMAT,
  TmuxError,
} from "./errors.js";

function requireValue(field: string, value: string): void {
  if (!value || value.trim().length === 0) {
    throw TmuxError.invalidInput(field);
  }
}

function buildPaneTarget(
  session: string,
  window: string
): string {
  requireValue("window target", window);

  if (window.includes(":")) {
    return window;
  }

  const windowSegment = exactWindowSegment(window);

  if (!session || session.trim().length === 0) {
    return windowSegment;
  }

  return `${session}:${windowSegment}`;
}

function exactWindowSegment(window: string): string {
  const trimmed = window.trim();
  if (trimmed.startsWith("=") || /^\d+$/.test(trimmed)) {
    return trimmed;
  }
  return `=${trimmed}`;
}

export function buildListSessionsArgs(): string[] {
  return ["list-sessions", "-F", SESSION_FORMAT];
}

export function buildHasSessionArgs(target: string): string[] {
  requireValue("session", target);
  return ["has-session", "-t", target];
}

export function buildNewSessionArgs(name: string): string[] {
  requireValue("session name", name);
  return [
    "new-session",
    "-d",
    "-s",
    name,
    "-P",
    "-F",
    SESSION_FORMAT,
  ];
}

export function buildRenameSessionArgs(
  oldName: string,
  newName: string
): string[] {
  requireValue("old session name", oldName);
  requireValue("new session name", newName);
  return ["rename-session", "-t", oldName, newName];
}

export function buildKillSessionArgs(name: string): string[] {
  requireValue("session name", name);
  return ["kill-session", "-t", name];
}

export function buildListWindowsArgs(session: string): string[] {
  requireValue("session", session);
  return ["list-windows", "-t", session, "-F", WINDOW_FORMAT];
}

export function buildSelectWindowArgs(target: string): string[] {
  requireValue("window target", target);
  return ["select-window", "-t", target];
}

export function buildRenameWindowArgs(
  target: string,
  name: string
): string[] {
  requireValue("window target", target);
  requireValue("window name", name);
  return ["rename-window", "-t", target, name];
}

export function buildNewWindowArgs(session: string, name: string): string[] {
  requireValue("session", session);
  requireValue("window name", name);
  return [
    "new-window",
    "-t",
    session,
    "-n",
    name,
    "-P",
    "-F",
    WINDOW_FORMAT,
  ];
}

export function buildKillWindowArgs(target: string): string[] {
  requireValue("window target", target);
  return ["kill-window", "-t", target];
}

export function buildListPanesArgs(
  session: string,
  window: string
): string[] {
  const target = buildPaneTarget(session, window);
  return ["list-panes", "-t", target, "-F", PANE_FORMAT];
}

export function buildSelectPaneArgs(target: string): string[] {
  requireValue("pane target", target);
  return ["select-pane", "-t", target];
}

export function buildSplitWindowArgs(
  target: string,
  horizontal: boolean
): string[] {
  requireValue("pane target", target);
  return [
    "split-window",
    horizontal ? "-h" : "-v",
    "-t",
    target,
    "-P",
    "-F",
    PANE_FORMAT,
  ];
}

export function buildKillPaneArgs(target: string): string[] {
  requireValue("pane target", target);
  return ["kill-pane", "-t", target];
}

export function buildClearHistoryArgs(target: string): string[] {
  requireValue("pane target", target);
  return ["clear-history", "-t", target];
}

export function buildSendKeysArgs(
  target: string,
  keys: string[]
): string[] {
  requireValue("pane target", target);
  if (keys.length === 0) {
    throw TmuxError.invalidInput("keys");
  }
  const args: string[] = ["send-keys", "-t", target];
  args.push(...keys);
  return args;
}

export function buildDisplayFormattedArgs(
  target: string,
  format: string
): string[] {
  requireValue("target", target);
  requireValue("format", format);
  return ["display-message", "-p", "-t", target, "-F", format];
}

export function buildCapturePaneArgs(
  target: string,
  maxBytes?: number
): string[] {
  requireValue("pane target", target);
  const args = ["capture-pane", "-p", "-e", "-J", "-t", target];
  if (maxBytes !== undefined && maxBytes > 0) {
    args.push("-S", String(maxBytes));
  }
  return args;
}

export function buildGetWindowLayoutArgs(target: string): string[] {
  requireValue("window target", target);
  return buildDisplayFormattedArgs(target, "#{window_layout}");
}

export { buildPaneTarget, exactWindowSegment };