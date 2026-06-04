import {
  FIELD_SEPARATOR,
  TmuxError,
} from "./errors.js";
import type { SessionInfoData, WindowInfo, PaneInfo } from "../../shared/types.js";

export type AttentionState = "none" | "attention" | "explicit";

export function deriveAttentionState(
  paneCurrentCommand: string,
  paneInMode: boolean,
  paneInputOff: boolean,
  alternateOn: boolean
): AttentionState {
  if (paneInMode || paneInputOff || alternateOn) {
    return "attention";
  }

  const cmd = paneCurrentCommand.toLowerCase();
  if (
    cmd.includes("vim") ||
    cmd.includes("emacs") ||
    cmd.includes("nano") ||
    cmd.includes("less") ||
    cmd.includes("more") ||
    cmd.includes("man") ||
    cmd.includes("git commit") ||
    cmd.includes("diff")
  ) {
    return "attention";
  }

  return "none";
}

function parseBoolField(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === "1" || trimmed === "true") {
    return true;
  }
  if (trimmed === "0" || trimmed === "false") {
    return false;
  }
  const num = parseInt(trimmed, 10);
  if (!isNaN(num)) {
    return num !== 0;
  }
  throw TmuxError.parse(`invalid boolean value: ${value}`);
}

function parseUsizeField(
  _row: string,
  field: string,
  value: string
): number {
  const trimmed = value.trim();
  const num = parseInt(trimmed, 10);
  if (isNaN(num)) {
    throw TmuxError.parse(`invalid ${field}: ${value}`);
  }
  return num;
}

function splitFormattedFields(row: string, count: 4): [string, string, string, string] | null;
function splitFormattedFields(row: string, count: 7): [string, string, string, string, string, string, string] | null;
function splitFormattedFields(
  row: string,
  count: 13
): [string, string, string, string, string, string, string, string, string, string, string, string, string] | null;
function splitFormattedFields(row: string, count: number): string[] | null {
  if (!row.includes(FIELD_SEPARATOR)) {
    return null;
  }
  const fields = row.split(FIELD_SEPARATOR);
  if (fields.length === count) {
    return fields;
  }
  return null;
}

function splitFirstLast(value: string): [number, number] | null {
  const first = value.indexOf(":");
  const last = value.lastIndexOf(":");
  if (first !== -1 && last !== -1 && first > 0 && last > first) {
    return [first, last];
  }
  return null;
}

function lastColonPositions(row: string, count: 5): [number, number, number, number, number] | null;
function lastColonPositions(row: string, count: 6): [number, number, number, number, number, number] | null;
function lastColonPositions(row: string, count: number): number[] | null {
  const positions: number[] = [];
  let searchFrom = row.length;

  for (let i = 0; i < count; i++) {
    const idx = row.lastIndexOf(":", searchFrom - 1);
    if (idx === -1) {
      return null;
    }
    positions.push(idx);
    searchFrom = idx;
  }

  return positions;
}

export function parseSessionRow(row: string): SessionInfoData {
  const trimmed = row.trim();
  if (!trimmed) {
    throw TmuxError.parse("empty session row");
  }

  const fields = splitFormattedFields(trimmed, 4);
  if (fields) {
    const attached = parseBoolField(fields[2]);
    const windowCount = parseUsizeField(trimmed, "window count", fields[3]);

    return {
      id: fields[0],
      name: fields[1],
      attached,
      windowCount,
      attentionState: "none",
    };
  }

  const firstLast = splitFirstLast(trimmed);
  if (!firstLast) {
    throw TmuxError.parse(`parse session row ${trimmed}: invalid format`);
  }

  const [first, last] = firstLast;
  const attached = parseBoolField(trimmed.slice(last + 1));

  return {
    id: trimmed.slice(0, first),
    name: trimmed.slice(first + 1, last),
    attached,
    windowCount: 0,
    attentionState: "none",
  };
}

export function parseWindowRow(row: string): WindowInfo {
  const trimmed = row.trim();
  if (!trimmed) {
    throw TmuxError.parse("empty window row");
  }

  const fields = splitFormattedFields(trimmed, 7);
  if (fields) {
    const index = parseUsizeField(trimmed, "index", fields[2]);
    const active = parseBoolField(fields[3]);
    const paneCount = parseUsizeField(trimmed, "pane count", fields[4]);

    return {
      ID: fields[0],
      Name: fields[1],
      Index: index,
      Active: active,
      PaneCount: paneCount,
      ActivePaneID: fields[5],
      ActivePaneTitle: fields[6],
      AttentionState: "none",
    };
  }

  const positions = lastColonPositions(trimmed, 5);
  if (!positions) {
    throw TmuxError.parse(`parse window row ${trimmed}: invalid format`);
  }

  const first = trimmed.indexOf(":");
  if (first === -1 || first === 0) {
    throw TmuxError.parse(`parse window row ${trimmed}: invalid format`);
  }

  const [fifthLast, fourthLast, thirdLast, secondLast, last] = positions;

  const index = parseUsizeField(trimmed, "index", trimmed.slice(fifthLast + 1, fourthLast));
  const active = parseBoolField(trimmed.slice(fourthLast + 1, thirdLast));
  const paneCount = parseUsizeField(trimmed, "pane count", trimmed.slice(thirdLast + 1, secondLast));

  return {
    ID: trimmed.slice(0, first),
    Name: trimmed.slice(first + 1, fifthLast),
    Index: index,
    Active: active,
    PaneCount: paneCount,
    ActivePaneID: trimmed.slice(secondLast + 1, last),
    ActivePaneTitle: trimmed.slice(last + 1),
    AttentionState: "none",
  };
}

export function parsePaneRow(row: string): PaneInfo {
  const trimmed = row.trim();
  if (!trimmed) {
    throw TmuxError.parse("empty pane row");
  }

  const fields = splitFormattedFields(trimmed, 13);
  if (fields) {
    const index = parseUsizeField(trimmed, "index", fields[2]);
    const active = parseBoolField(fields[3]);
    const width = parseUsizeField(trimmed, "width", fields[4]);
    const height = parseUsizeField(trimmed, "height", fields[5]);
    const left = parseUsizeField(trimmed, "left", fields[6]);
    const top = parseUsizeField(trimmed, "top", fields[7]);
    const dead = parseBoolField(fields[8]);
    const inputOff = parseBoolField(fields[9]);
    const inMode = parseBoolField(fields[10]);
    const alternateOn = parseBoolField(fields[11]);
    const currentCommand = fields[12];

    const attentionState = deriveAttentionState(
      currentCommand,
      inMode,
      inputOff,
      alternateOn
    );

    return {
      ID: fields[0],
      Title: fields[1],
      Index: index,
      Active: active,
      Width: width,
      Height: height,
      Left: left,
      Top: top,
      AttentionState: dead ? "explicit" : attentionState,
    };
  }

  const positions = lastColonPositions(trimmed, 6);
  if (!positions) {
    throw TmuxError.parse(`parse pane row ${trimmed}: invalid format`);
  }

  const first = trimmed.indexOf(":");
  if (first === -1 || first === 0) {
    throw TmuxError.parse(`parse pane row ${trimmed}: invalid format`);
  }

  const [sixthLast, fifthLast, fourthLast, thirdLast, secondLast, last] = positions;

  const index = parseUsizeField(trimmed, "index", trimmed.slice(sixthLast + 1, fifthLast));
  const active = parseBoolField(trimmed.slice(fifthLast + 1, fourthLast));
  const width = parseUsizeField(trimmed, "width", trimmed.slice(fourthLast + 1, thirdLast));
  const height = parseUsizeField(trimmed, "height", trimmed.slice(thirdLast + 1, secondLast));
  const left = parseUsizeField(trimmed, "left", trimmed.slice(secondLast + 1, last));
  const top = parseUsizeField(trimmed, "top", trimmed.slice(last + 1));

  const attentionState = deriveAttentionState("", false, false, false);

  return {
    ID: trimmed.slice(0, first),
    Title: trimmed.slice(first + 1, sixthLast),
    Index: index,
    Active: active,
    Width: width,
    Height: height,
    Left: left,
    Top: top,
    AttentionState: attentionState,
  };
}

export function parseSessionsOutput(output: string): SessionInfoData[] {
  return parseRows(output, parseSessionRow);
}

export function parseWindowsOutput(output: string): WindowInfo[] {
  return parseRows(output, parseWindowRow);
}

export function parsePanesOutput(output: string): PaneInfo[] {
  return parseRows(output, parsePaneRow);
}

function parseRows<T>(
  output: string,
  parse: (row: string) => T
): T[] {
  const trimmed = output.trim();
  if (!trimmed) {
    return [];
  }

  const lines = trimmed.split("\n");
  const results: T[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (trimmedLine.length > 0) {
      results.push(parse(trimmedLine));
    }
  }

  return results;
}
