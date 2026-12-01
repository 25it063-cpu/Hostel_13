// level.test.ts — guards that the real hostel-13 level JSON is loadable and
// structurally valid, and that an engine world can be created from it
// (the app's main.ts depends on exactly this path succeeding).

import { describe, it, expect } from "vitest";
import { loadLevel, createEngineWorld, validateLevel } from "wraith-engine";
import hostelLevelJson from "./levels/hostel-13.json";

describe("hostel-13 level loading", () => {
  it("loads without LoadError and passes the validator", () => {
    const level = loadLevel(JSON.stringify(hostelLevelJson));
    const errors = validateLevel(level).filter((f) => f.severity === "error");
    expect(errors).toEqual([]);
  });

  it("creates a working engine world", () => {
    const level = loadLevel(JSON.stringify(hostelLevelJson));
    const engine = createEngineWorld(level);
    expect(engine.state.currentRoomId).toBe(level.startRoom);
    expect(engine.state.inventory).toEqual([]);
  });
});
