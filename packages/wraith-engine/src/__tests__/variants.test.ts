/**
 * Example tests for conditional text and flags (engine-story task 1.4).
 *
 * _Requirements: 10.1, 10.2, 10.4, 10.5_
 */

import { describe, expect, it } from "vitest";
import { createEngineWorld } from "../engine.js";
import { Level, WraithEvent } from "../types.js";

// Player starts at (3,3) facing south. All objects are solid, so a blocked
// move turns the player toward the object.
//  - north (3,2): note "pick"   -> first match wins / default
//  - west  (2,3): terminal "setter" sets flags f1 and f2
//  - south (3,4): note "reread" -> default sets "seen"; later text differs
//  - east  (4,3): ghost "talker" -> default sets "x" at selection
const level: Level = {
  startRoom: "lobby",
  startPosition: { col: 3, row: 3 },
  rooms: [
    {
      id: "lobby",
      width: 7,
      height: 7,
      walls: [],
      entryPoints: [],
      objects: [
        {
          id: "pick",
          type: "note",
          position: { col: 3, row: 2 },
          variants: [
            { conditions: [{ flag: "f1", set: true }], text: "one" },
            { conditions: [{ flag: "f2", set: true }], text: "two" },
            { text: "default" },
          ],
        },
        {
          id: "setter",
          type: "terminal",
          position: { col: 2, row: 3 },
          variants: [{ text: "set", setFlags: ["f1", "f2"] }],
        },
        {
          id: "reread",
          type: "note",
          position: { col: 3, row: 4 },
          variants: [
            { conditions: [{ flag: "seen", set: true }], text: "second read" },
            { text: "first read", setFlags: ["seen"] },
          ],
        },
        {
          id: "talker",
          type: "ghost",
          position: { col: 4, row: 3 },
          characterId: "byte",
          variants: [
            { conditions: [{ flag: "x", set: true }], text: ["X1", "X2"] },
            { text: ["D1", "D2"], setFlags: ["x"] },
          ],
        },
      ],
    },
  ],
} as Level;

function makeEngine() {
  const events: WraithEvent[] = [];
  const engine = createEngineWorld(level);
  engine.on((e) => events.push(e));
  const texts = () =>
    events
      .filter((e) => e.type === "dialog_text")
      .map((e) => (e as { text: string }).text);
  const face = (d: "north" | "south" | "east" | "west") =>
    engine.dispatch({ type: "move", direction: d });
  return { engine, texts, face };
}

describe("variant selection order (Req 10.1, 10.2, 10.4)", () => {
  it("uses the default when no condition matches", () => {
    const { engine, texts, face } = makeEngine();
    face("north");
    engine.dispatch({ type: "interact" });
    expect(texts()).toEqual(["default"]);
  });

  it("first matching variant wins, top to bottom, when several match", () => {
    const { engine, texts, face } = makeEngine();
    face("west");
    engine.dispatch({ type: "interact" }); // sets f1 and f2
    face("north");
    engine.dispatch({ type: "interact" });
    expect(texts()).toEqual(["set", "one"]);
  });
});

describe("flags across conversations (Req 10.5)", () => {
  it("text changes on the next conversation after a flag change", () => {
    const { engine, texts } = makeEngine();
    engine.dispatch({ type: "interact" }); // faces south: reread
    expect(engine.state.flags).toContain("seen");
    engine.dispatch({ type: "interact" });
    expect(texts()).toEqual(["first read", "second read"]);
  });

  it("advance_dialog does not re-select after a mid-conversation flag change", () => {
    const { engine, texts, face } = makeEngine();
    face("east");
    engine.dispatch({ type: "interact" }); // selects default, sets "x"
    expect(engine.state.flags).toContain("x");
    engine.dispatch({ type: "advance_dialog" });
    expect(texts()).toEqual(["D1", "D2"]); // not X2
  });
});

describe("flag persistence (Req 10.5)", () => {
  it("flags persist until restart()", () => {
    const { engine, texts } = makeEngine();
    engine.dispatch({ type: "interact" });
    expect([...engine.state.flags]).toEqual(["seen"]);
    engine.dispatch({ type: "interact" });
    expect(texts()).toEqual(["first read", "second read"]);

    engine.dispatch({ type: "restart" });
    expect([...engine.state.flags]).toEqual([]);
    engine.dispatch({ type: "interact" });
    expect(texts()[2]).toBe("first read");
  });

  it("save() and restore() roundtrip flags", () => {
    const { engine, texts } = makeEngine();
    engine.dispatch({ type: "interact" });
    const saved = engine.save();
    engine.restart();
    expect([...engine.state.flags]).toEqual([]);
    engine.restore(saved);
    expect([...engine.state.flags]).toEqual(["seen"]);
    engine.dispatch({ type: "interact" });
    expect(texts()[1]).toBe("second read");
  });
});
