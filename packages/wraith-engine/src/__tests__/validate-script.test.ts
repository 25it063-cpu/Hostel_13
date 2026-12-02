import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(__dirname, "../../../..");

function runScript(levelText: string): number | null {
  const file = join(mkdtempSync(join(tmpdir(), "lvl-")), "level.json");
  writeFileSync(file, levelText);
  const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
  return spawnSync(cmd, ["vite-node", "scripts/validate-levels.js", file], {
    cwd: root,
    shell: process.platform === "win32",
  }).status;
}

describe("validate-levels script exit code (Requirements 1.4)", () => {
  it("exits non-zero for an invalid level", () => {
    expect(runScript('{"not":"a level"}')).not.toBe(0);
  });

  it("exits zero for a valid level", () => {
    const valid = readFileSync(join(root, "apps/hostel-13/src/levels/hostel-13.json"), "utf8");
    expect(runScript(valid)).toBe(0);
  });
});
