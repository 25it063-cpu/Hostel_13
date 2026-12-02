// Validates every real level with the engine's validateLevel.
// Exits 1 if any finding has severity "error"; warnings do not fail the run.
// Run via `npm run validate-levels` (vite-node handles the TypeScript engine).
import { readFileSync } from "node:fs";
import { loadLevel, validateLevel } from "../packages/wraith-engine/src/index.ts";

// Optional file arguments override the default level list (used by tests).
const args = process.argv.slice(2);
const LEVELS = args.length ? args : ["apps/hostel-13/src/levels/hostel-13.json"];

let errors = 0;
for (const file of LEVELS) {
  let findings;
  try {
    findings = validateLevel(loadLevel(readFileSync(file, "utf8"), file));
  } catch (e) {
    findings = [{ severity: "error", message: `load failed: ${e.message}` }];
  }
  console.log(`${file}: ${findings.length} finding(s)`);
  for (const f of findings) {
    const where = [f.roomId, f.objectId].filter(Boolean).join("/");
    console.log(`  [${f.severity}] ${where ? where + ": " : ""}${f.message}`);
    if (f.severity === "error") errors++;
  }
}
process.exit(errors > 0 ? 1 : 0);
