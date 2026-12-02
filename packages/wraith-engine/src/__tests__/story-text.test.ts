/**
 * Example tests for intro lines, entry text and HUD objective
 * (engine-story task 2.2).
 *
 * _Requirements: 11.1, 11.2, 11.3_
 */

import { describe, expect, it } from "vitest";
import { createEngineWorld } from "../engine.js";
import { Level, WraithEvent } from "../types.js";

// Room "a": player starts at (3,3) facing south.
//  - north (3,2): terminal "setter" sets flag "f"
//  - west  (2,3): item "key"
//  - east  (4,3): alcove door "vault" with an item lock (key)
//  - south: door "to-b" at (3,6) -> room "b" entry "in"
// Room "b": door "to-a" at (3,0) -> room "a" entry "back".
function makeLevel(opts: { story: boolean }): Level {
  return {
    startRoom: "a",
    startPosition: { col: 3, row: 3 },
    ...(opts.story
      ? {
          introLines: ["I1", "I2"],
          hudObjectives: [
            { conditions: [{ lock: "vault", unlocked: true }], text: "L" },
            { conditions: [{ item: "key", carried: true }], text: "I" },
            { conditions: [{ flag: "f", set: true }], text: "F" },
            { text: "D" },
          ],
        }
      : {}),
    rooms: [
      {
        id: "a",
        width: 7,
        height: 7,
        walls: [],
        entryPoints: [{ name: "back", position: { col: 3, row: 5 } }],
        ...(opts.story ? { entryText: [{ text: "A-entry" }] } : {}),
        objects: [
          {
            id: "setter",
            type: "terminal",
            position: { col: 3, row: 2 },
            variants: [{ text: "set", setFlags: ["f"] }],
          },
          {
            id: "key",
            type: "item",
            position: { col: 2, row: 3 },
            name: "Key",
            description: "A key",
          },
          {
            id: "vault",
            type: "door",
            position: { col: 4, row: 3 },
            lock: { type: "item", requiredItemId: "key", lockedMessage: "Locked" },
          },
          {
            id: "to-b",
            type: "door",
            position: { col: 3, row: 6 },
            targetRoom: "b",
            targetEntryPoint: "in",
          },
        ],
      },
      {
        id: "b",
        width: 7,
        height: 7,
        walls: [],
        entryPoints: [{ name: "in", position: { col: 3, row: 3 } }],
        ...(opts.story ? { entryText: [{ text: "B-entry" }] } : {}),
        objects: [
          {
            id: "to-a",
            type: "door",
            position: { col: 3, row: 0 },
            targetRoom: "a",
            targetEntryPoint: "back",
          },
        ],
      },
    ],
  } as Level;
}

function setup(story: boolean) {
  const events: WraithEvent[] = [];
  const engine = createEngineWorld(makeLevel({ story }));
  engine.on((e) => events.push(e));
  const texts = () =>
    events
      .filter((e) => e.type === "dialog_text")
      .map((e) => (e as { text: string }).text);
  const huds = () =>
    events
      .filter((e) => e.type === "state_changed")
      .map((e) => (e as { hudText: string }).hudText);
  const move = (d: "north" | "south" | "east" | "west", n = 1) => {
    for (let i = 0; i < n; i++) engine.dispatch({ type: "move", direction: d });
  };
  return { engine, events, texts, huds, move };
}

describe("intro lines (Req 11.1)", () => {
  it("start() emits the first intro line before any input; E steps through the rest", () => {
    const { engine, texts } = setup(true);
    engine.start();
    expect(texts()).toEqual(["I1"]);
    engine.dispatch({ type: "advance_dialog" });
    engine.dispatch({ type: "advance_dialog" });
    expect(texts()).toEqual(["I1", "I2", "A-entry"]);
  });

  it("restart() emits the intro again", () => {
    const { engine, events, texts } = setup(true);
    engine.start();
    engine.dispatch({ type: "move", direction: "south" });
    events.length = 0;
    engine.dispatch({ type: "restart" });
    expect(texts()).toEqual(["I1"]);
  });

  it("emits no dialog when introLines and entry text are absent", () => {
    const { engine, texts } = setup(false);
    engine.start();
    expect(texts()).toEqual([]);
  });
});

describe("room entry text (Req 11.2)", () => {
  it("is shown once per visit history", () => {
    const { engine, texts, move } = setup(true);
    engine.start();
    // Close the opening conversation.
    for (let i = 0; i < 3; i++) engine.dispatch({ type: "advance_dialog" });
    move("south", 3); // into room b (first visit)
    expect(texts()).toContain("B-entry");
    engine.dispatch({ type: "advance_dialog" }); // close
    move("north", 3); // back to a (visited at start)
    expect(texts().filter((t) => t === "A-entry")).toHaveLength(1);
    move("south", 3); // b again
    expect(texts().filter((t) => t === "B-entry")).toHaveLength(1);
  });
});

describe("HUD objective (Req 11.3)", () => {
  it("updates as flags, items and locks change", () => {
    const { engine, huds, move } = setup(true);
    engine.start();
    expect(huds().at(-1)).toBe("D");
    for (let i = 0; i < 3; i++) engine.dispatch({ type: "advance_dialog" });

    move("north"); // face the terminal
    engine.dispatch({ type: "interact" });
    expect(huds().at(-1)).toBe("F");

    move("west"); // face the key
    engine.dispatch({ type: "interact" });
    expect(huds().at(-1)).toBe("I");

    move("east"); // face the vault
    engine.dispatch({ type: "interact" });
    expect(huds().at(-1)).toBe("L");
  });

  it("is empty when hudObjectives is absent", () => {
    const { engine, huds } = setup(false);
    engine.start();
    engine.dispatch({ type: "move", direction: "north" });
    engine.dispatch({ type: "interact" });
    expect(huds().length).toBeGreaterThan(0);
    expect(huds().every((h) => h === "")).toBe(true);
  });
});
