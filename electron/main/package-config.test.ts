import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

describe("Electron package config", () => {
  it("keeps node-pty JavaScript inside asar so spawn-helper resolves once", () => {
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8"),
    ) as {
      build?: {
        asarUnpack?: string[];
      };
    };

    const asarUnpack = packageJson.build?.asarUnpack ?? [];

    expect(asarUnpack).toContain("**/*.node");
    expect(asarUnpack).toContain("node_modules/node-pty/build/Release/spawn-helper");
    expect(asarUnpack).not.toContain("node_modules/node-pty/**/*");
    expect(asarUnpack).not.toContain("node_modules/better-sqlite3/**/*");
  });
});
