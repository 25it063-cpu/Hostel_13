/**
 * Example tests for the win exit, input freeze and restart (engine-story 3.2).
 * Validates: Requirements 7.1, 7.2, 7.3
 */

import { describe, expect, it } from "vitest";
import { createEngineWorld } from "../engine.js";
import { Level, WraithEvent } from "../types.js";

// Room r1 (7x7), player at (2,2) facing south.
//   item "key" at (2,3); win door at (3,2); ordinary exit door at (1,2) to r2.
function makeLevel(): Level {
  return {
    startRoom: "r1",
    startPosition: { col: 2, row: 2 },
    winTextLines: ["You got out."],
    rooms: [
      {
        id: "r1",
        width: 7,
        height: 7,
        walls: [],
        entryPoints: [],
        objects: [
          { id: "key", type: "item", position: { col: 2, row: 3 }, name: "Key", description: "A key." },
          {
            id: "win_door",
            type: "door",
            position: { col: 3, row: 2 },
            targetRoom: "r2",
            targetEntryPoint: "in",
            winExit: true,
          },
          {
            id: "door_r2",
            type: "door",
            position: { col: 1, row: 2 },
            targetRoom: "r2",
            targetEntryPoint: "in",
          },
        ],
      },
      {
        id: "r2",
        width: 5,
        height: 5,
        walls: [],
        entryPoints: [{ name: "in", position: { col: 2, row: 2 } }],
        objects: [],
      },
    ],
  };
}

function setup() {
  const engine = createEngineWorld(makeLevel());
  const events: WraithEvent[] = [];
  engine.on((e) => events.push(e));
  return { engine, events };
}

describe("engine-story — win, freeze and restart", () => {
  it("a win exit emits win_screen with no room_changed and no time field", () => {
    const { engine, events } = setup();
    engine.dispatch({ type: "move", direction: "east" });

    expect(events.some((e) => e.type === "room_changed")).toBe(false);
    const win = events.find((e) => e.type === "win_screen") as Extract<
      WraithEvent,
      { type: "win_screen" }
    >;
    expect(win).toBeDefined();
    expect(win.lines).toEqual(["You got out."]);
    expect(win.moves).toBe(1);
    expect(Object.keys(win).sort()).toEqual(["lines", "moves", "type"]);
  });

  it("move and interact emit nothing and leave state unchanged until restart", () => {
    const { engine, events } = setup();
    engine.dispatch({ type: "move", direction: "east" });
    const before = JSON.stringify(engine.state);
    const count = events.length;

    engine.dispatch({ type: "move", direction: "west" });
    engine.dispatch({ type: "interact" });
    expect(events.length).toBe(count);
    expect(JSON.stringify(engine.state)).toBe(before);

    engine.dispatch({ type: "restart" });
    events.length = 0;
    engine.dispatch({ type: "move", direction: "north" });
    expect(events.some((e) => e.type === "move_completed")).toBe(true);
  });

  it("restart resets flags, inventory, locks, visitedRooms and moveCounter", () => {
    const { engine } = setup();
    const saved = engine.save();
    engine.restore({
      ...saved,
      moveCounter: 7,
      flags: ["seen"],
      inventory: ["key"],
      visitedRooms: ["r1", "r2"],
      roomStates: { r1: { removedObjectIds: ["key"], unlockedObjectIds: ["door_r2"] } },
    });
    engine.dispatch({ type: "restart" });

    const s = engine.state;
    expect(s.flags).toEqual([]);
    expect(s.inventory).toEqual([]);
    expect(s.visitedRooms).toEqual(["r1"]);
    expect(s.moveCounter).toBe(0);
    expect(s.roomStates["r1"].unlockedObjectIds).toEqual([]);
    expect(s.roomStates["r1"].removedObjectIds).toEqual([]);
  });

  it("save and restore roundtrip flags, visitedRooms and moveCounter", () => {
    const { engine } = setup();
    const saved = engine.save();
    const custom = { ...saved, moveCounter: 5, flags: ["a", "b"], visitedRooms: ["r1", "r2"] };
    engine.restore(custom);

    const out = engine.save();
    expect(out.flags).toEqual(["a", "b"]);
    expect(out.visitedRooms).toEqual(["r1", "r2"]);
    expect(out.moveCounter).toBe(5);
  });
});
