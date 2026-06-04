/**
 * JSONC (JSON with Comments) parsing utilities
 * Uses jsonc-parser for handling comments and trailing commas
 */

import * as jsoncParser from "jsonc-parser";

export interface JsoncParseError {
  message: string;
  line: number;
  column: number;
}

/**
 * Parse JSONC string to object
 * Handles single-line (//) and multi-line (/* *\/) comments
 * Supports trailing commas
 */
export function parseJsonc(input: string): unknown {
  const errors: jsoncParser.ParseError[] = [];
  const trimmed = input.trim();

  // Empty input returns null-like
  if (trimmed === "") {
    return null;
  }

  const result = jsoncParser.parse(trimmed, errors, {
    allowTrailingComma: true,
  });

  if (errors.length > 0) {
    const firstError = errors[0]!;
    throw new Error(
      `JSONC parse error at line ${firstError.offset}: ${jsoncParser.printParseErrorCode(firstError.error)}`
    );
  }

  return result;
}

/**
 * Parse JSONC string to specific type
 */
export function parseJsoncAs<T>(input: string): T {
  const parsed = parseJsonc(input);
  return parsed as T;
}

/**
 * Stringify object to JSON with optional formatting
 */
export function stringifyJson(value: unknown, pretty: boolean = true): string {
  if (pretty) {
    return JSON.stringify(value, null, 2) + "\n";
  }
  return JSON.stringify(value);
}

/**
 * Extract JSONC comments from input (for preserving comments on update)
 * Note: jsonc-parser doesn't preserve comments, so this is for reference
 */
export function extractComments(input: string): { lineComments: string[]; blockComments: string[] } {
  const lineComments: string[] = [];
  const blockComments: string[] = [];

  let inString = false;
  let escaped = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
      i++;
      continue;
    }

    // Single-line comment
    if (ch === "/" && input[i + 1] === "/") {
      const start = i;
      i += 2;
      let comment = "";
      while (i < input.length && input[i] !== "\n") {
        comment += input[i];
        i++;
      }
      lineComments.push(comment);
      continue;
    }

    // Multi-line comment
    if (ch === "/" && input[i + 1] === "*") {
      const start = i;
      i += 2;
      let comment = "";
      while (i < input.length - 1) {
        if (input[i] === "*" && input[i + 1] === "/") {
          i += 2;
          break;
        }
        comment += input[i];
        i++;
      }
      blockComments.push(comment);
      continue;
    }

    i++;
  }

  return { lineComments, blockComments };
}

/**
 * Check if input is valid JSONC (parseable)
 */
export function isValidJsonc(input: string): boolean {
  try {
    parseJsonc(input);
    return true;
  } catch {
    return false;
  }
}

/**
 * Format JSONC with proper indentation
 */
export function formatJsonc(input: string): string {
  const parsed = parseJsonc(input);
  if (parsed === null) {
    return "";
  }
  return stringifyJson(parsed, true);
}

/**
 * Remove all comments from JSONC to get raw JSON
 */
export function stripJsoncComments(input: string): string {
  const errors: jsoncParser.ParseError[] = [];
  const result = jsoncParser.parse(input, errors);
  return JSON.stringify(result);
}

/**
 * Get parse error details as structured object
 */
export function getJsoncErrors(input: string): JsoncParseError[] {
  const errors: jsoncParser.ParseError[] = [];
  jsoncParser.parse(input, errors);

  // Simple line/column calculation
  const lines = input.split("\n");
  let offset = 0;

  return errors.map((err) => {
    let line = 1;
    let column = 1;

    for (let i = 0; i < err.offset && i < input.length; i++) {
      if (input[i] === "\n") {
        line++;
        column = 1;
      } else {
        column++;
      }
    }

    return {
      message: jsoncParser.printParseErrorCode(err.error),
      line,
      column,
    };
  });
}
