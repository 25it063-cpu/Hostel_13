/**
 * Unit tests for createEngineWorld — engine-puzzles task 3
 * (events, input actions, dialog session, state integration).
 *
 * All tests drive the engine via dispatch() with real actions.
 *
 * Feature: engine-puzzles
 * Validates: Requirements 3.1, 3.3, 4.1, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3,
 *            5.4, 5.6, 5.8
 */

import { describe, expect, it } from "vitest";
import { createEngineWorld } from "../engine.js";
import { Level, Room, WraithEvent, InputAction } from "../types.js";

// ---------------------------------------------------------------------------
// Test level
// ---------------------------------------------------------------------------

/**
 * Single room, 7x7, player starts at (2,2) facing south.
 *
 *   - item  "key"       at (2,3)  — south of the player
 *   - door  "door_code" at (3,2)  — east,  code lock (alcove: no targetRoom)
 *   - door  "door_quiz" at (1,2)  — west,  question lock (alcove)
 *   - door  "door_item" at (2,1)  — north, item lock on "key", consumed
 */
function makeLevel(): Level {
  const room: Room = {
    id: "r1",
    width: 7,
    height: 7,
    walls: [],
    entryPoints: [],
    objects: [
      {
        id: "hint_note",
        type: "note",
        position: { col: 5, row: 5 },
        variants: [{ text: "The code is 1234. The answer is 4." }],
      },
      {
        id: "key",
        type: "item",
        position: { col: 2, row: 3 },
        name: "Brass Key",
        description: "A small brass key.",
      },
      {
        id: "door_code",
        type: "door",
        position: { col: 3, row: 2 },
        lock: {
          type: "code",
          correctCode: "1234",
          lockedMessage: "It needs a code.",
          wrongMessage: "Wrong code.",
          answerSourceIds: ["hint_note"],
        },
      },
      {
        id: "door_quiz",
        type: "door",
        position: { col: 1, row: 2 },
        lock: {
          type: "question",
          prompt: "2 + 2?",
          options: ["4", "5", "6", "7"],
          correctIndex: 0,
          hint: "Basic arithmetic.",
          lockedMessage: "Answer the question.",
          wrongMessage: "Not that one.",
          answerSourceIds: ["hint_note"],
        },
      },
      {
        id: "door_item",
        type: "door",
        position: { col: 2, row: 1 },
        lock: {
          type: "item",
          requiredItemId: "key",
          consumed: true,
          lockedMessage: "It needs the brass key.",
        },
      },
    ],
  };
  return {
    startRoom: "r1",
    startPosition: { col: 2, row: 2 },
    rooms: [room],
  };
}

function makeEngine() {
  const engine = createEngineWorld(makeLevel());
  const events: WraithEvent[] = [];
  engine.on((e) => events.push(e));
  return { engine, events };
}

// ---------------------------------------------------------------------------
// Item pickup (Requirements 4.1, 3.1)
// ---------------------------------------------------------------------------

describe("engine-puzzles — item pickup", () => {
  it("interacting with an item emits item_picked_up and changes state", () => {
    const { engine, events } = makeEngine();

    // Player faces south; the item is at (2,3).
    engine.dispatch({ type: "interact" });

    const pickupEvent = events.find((e) => e.type === "item_picked_up") as
      | Extract<WraithEvent, { type: "item_picked_up" }>
      | undefined;
    expect(pickupEvent).toBeDefined();
    expect(pickupEvent!.itemId).toBe("key");
    expect(pickupEvent!.name).toBe("Brass Key");

    expect(engine.state.inventory).toEqual(["key"]);
    expect(engine.state.roomStates["r1"].removedObjectIds).toContain("key");
  });

  it("picking the item up opens the tile: the player can move south", () => {
    const { engine } = makeEngine();

    engine.dispatch({ type: "interact" }); // pick up key
    engine.dispatch({ type: "move", direction: "south" });

    expect(engine.state.player.position).toEqual({ col: 2, row: 3 });
  });
});

// ---------------------------------------------------------------------------
// Code lock (Requirements 5.2, 5.4, 5.5)
// ---------------------------------------------------------------------------

describe("engine-puzzles — code lock", () => {
  it("interacting with a locked code door emits lock_prompt", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "east" }); // blocked, faces east
    engine.dispatch({ type: "interact" });

    const prompt = events.find((e) => e.type === "lock_prompt") as
      | Extract<WraithEvent, { type: "lock_prompt" }>
      | undefined;
    expect(prompt).toBeDefined();
    expect(prompt!.objectId).toBe("door_code");
    expect(prompt!.kind).toBe("code");
    expect(prompt!.message).toBe("It needs a code.");
  });

  it("a wrong code emits lock_result unlocked:false and keeps the door locked", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "0000" });

    const results = events.filter((e) => e.type === "lock_result") as Array<
      Extract<WraithEvent, { type: "lock_result" }>
    >;
    expect(results).toHaveLength(1);
    expect(results[0].unlocked).toBe(false);
    expect(results[0].message).toBe("Wrong code.");
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_code");

    // Unlimited retry: another wrong attempt still emits, still locked.
    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "9999" });
    expect(events.filter((e) => e.type === "lock_result")).toHaveLength(2);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_code");
  });

  it("the correct code unlocks: lock_result true + door_unlocked + alcove_opened, and the tile becomes walkable", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "1234" });

    const result = events.find((e) => e.type === "lock_result") as
      | Extract<WraithEvent, { type: "lock_result" }>
      | undefined;
    expect(result).toBeDefined();
    expect(result!.unlocked).toBe(true);

    expect(events.some((e) => e.type === "door_unlocked")).toBe(true);
    expect(events.some((e) => e.type === "alcove_opened")).toBe(true);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("door_code");

    // The alcove door (no targetRoom) is now walkable via the existing
    // movement check: moving east from (2,2) lands on (3,2).
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.player.position).toEqual({ col: 3, row: 2 });
  });
});

// ---------------------------------------------------------------------------
// Question lock (Requirements 5.3, 5.4)
// ---------------------------------------------------------------------------

describe("engine-puzzles — question lock", () => {
  it("interacting with a locked question door emits lock_prompt with options", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "west" }); // blocked, faces west
    engine.dispatch({ type: "interact" });

    const prompt = events.find((e) => e.type === "lock_prompt") as
      | Extract<WraithEvent, { type: "lock_prompt" }>
      | undefined;
    expect(prompt).toBeDefined();
    expect(prompt!.objectId).toBe("door_quiz");
    expect(prompt!.kind).toBe("question");
    expect(prompt!.prompt).toBe("2 + 2?");
    expect(prompt!.options).toEqual(["4", "5", "6", "7"]);
  });

  it("a wrong answer emits lock_result unlocked:false with the hint; the correct answer unlocks", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "west" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "submit_answer", objectId: "door_quiz", index: 2 });

    const wrong = events.find((e) => e.type === "lock_result") as
      | Extract<WraithEvent, { type: "lock_result" }>
      | undefined;
    expect(wrong).toBeDefined();
    expect(wrong!.unlocked).toBe(false);
    expect(wrong!.message).toBe("Not that one.");
    expect(wrong!.hint).toBe("Basic arithmetic.");
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_quiz");

    engine.dispatch({ type: "submit_answer", objectId: "door_quiz", index: 0 });

    const right = events
      .filter((e) => e.type === "lock_result")
      .pop() as Extract<WraithEvent, { type: "lock_result" }>;
    expect(right.unlocked).toBe(true);
    expect(events.some((e) => e.type === "door_unlocked")).toBe(true);
    expect(events.some((e) => e.type === "alcove_opened")).toBe(true);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("door_quiz");

    // Alcove door walkable: moving west from (2,2) lands on (1,2).
    engine.dispatch({ type: "move", direction: "west" });
    expect(engine.state.player.position).toEqual({ col: 1, row: 2 });
  });
});

// ---------------------------------------------------------------------------
// Item lock (Requirement 5.1)
// ---------------------------------------------------------------------------

describe("engine-puzzles — item lock", () => {
  it("without the item: lock_result unlocked:false with the locked message", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "move", direction: "north" }); // blocked, faces north
    engine.dispatch({ type: "interact" });

    const result = events.find((e) => e.type === "lock_result") as
      | Extract<WraithEvent, { type: "lock_result" }>
      | undefined;
    expect(result).toBeDefined();
    expect(result!.unlocked).toBe(false);
    expect(result!.message).toBe("It needs the brass key.");
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_item");
  });

  it("with the item: unlocks, consumes the item (consumed: true) and opens the alcove", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "interact" });           // pick up key (facing south)
    engine.dispatch({ type: "move", direction: "north" }); // blocked, faces north
    engine.dispatch({ type: "interact" });           // item lock opens

    expect(events.some((e) => e.type === "item_consumed")).toBe(true);
    const consumed = events.find((e) => e.type === "item_consumed") as
      | Extract<WraithEvent, { type: "item_consumed" }>
      | undefined;
    expect(consumed!.itemId).toBe("key");
    expect(engine.state.inventory).toEqual([]);
    expect(events.some((e) => e.type === "door_unlocked")).toBe(true);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("door_item");

    // Alcove door walkable: moving north from (2,2) lands on (2,1).
    engine.dispatch({ type: "move", direction: "north" });
    expect(engine.state.player.position).toEqual({ col: 2, row: 1 });
  });
});

// ---------------------------------------------------------------------------
// open_inventory (Requirement 4.2 / interface)
// ---------------------------------------------------------------------------

describe("engine-puzzles — open_inventory", () => {
  it("emits inventory_opened without changing state", () => {
    const { engine, events } = makeEngine();
    const before = engine.save();

    engine.dispatch({ type: "open_inventory" });

    expect(events.some((e) => e.type === "inventory_opened")).toBe(true);
    expect(engine.state).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// Save / restore / dialog session (Requirement 5.8)
// ---------------------------------------------------------------------------

describe("engine-puzzles — save/restore and session reset", () => {
  it("save/restore preserves inventory and unlock states", () => {
    const { engine } = makeEngine();

    engine.dispatch({ type: "interact" });                 // pick up key
    engine.dispatch({ type: "move", direction: "east" }); // face code door
    engine.dispatch({ type: "interact" });                 // prompt
    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "1234" });
    expect(engine.state.inventory).toEqual(["key"]);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("door_code");

    const saved = engine.save();
    engine.restart();
    expect(engine.state.inventory).toEqual([]);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toEqual([]);

    engine.restore(saved);
    expect(engine.state.inventory).toEqual(["key"]);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("door_code");
    expect(engine.state.roomStates["r1"].removedObjectIds).toContain("key");
  });

  it("restore resets the dialog session: a submit without a fresh prompt is a no-op", () => {
    const { engine, events } = makeEngine();

    // Arm the quiz prompt (activeLock set).
    engine.dispatch({ type: "move", direction: "west" });
    engine.dispatch({ type: "interact" });
    expect(events.some((e) => e.type === "lock_prompt")).toBe(true);

    const saved = engine.save();
    engine.restart();
    engine.restore(saved);

    // Session was reset: the correct answer without a new prompt must be
    // ignored — no lock_result, no unlock.
    const eventCount = events.length;
    engine.dispatch({ type: "submit_answer", objectId: "door_quiz", index: 0 });

    expect(events.length).toBe(eventCount);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_quiz");
  });

  it("restart clears unlockedObjectIds and inventory in all roomStates", () => {
    const { engine } = makeEngine();

    engine.dispatch({ type: "interact" });                 // key picked up
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "1234" });
    engine.dispatch({ type: "move", direction: "north" });
    engine.dispatch({ type: "interact" });                 // item lock opens, key consumed

    engine.dispatch({ type: "restart" });

    expect(engine.state.inventory).toEqual([]);
    for (const roomState of Object.values(engine.state.roomStates)) {
      expect(roomState.unlockedObjectIds).toEqual([]);
      expect(roomState.removedObjectIds).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// Unknown / invalid actions (Requirement 6.3)
// ---------------------------------------------------------------------------

describe("engine-puzzles — unknown and invalid actions", () => {
  it("submit_code for a non-existent object is ignored without throwing", () => {
    const { engine, events } = makeEngine();
    const before = engine.save();

    expect(() =>
      engine.dispatch({ type: "submit_code", objectId: "no_such_door", code: "1" })
    ).not.toThrow();

    expect(events).toHaveLength(0);
    expect(engine.state).toEqual(before);
  });

  it("submit_code without an active prompt is a no-op", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "submit_code", objectId: "door_code", code: "1234" });

    expect(events).toHaveLength(0);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_code");
  });

  it("submit_answer without an active prompt is a no-op", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "submit_answer", objectId: "door_quiz", index: 0 });

    expect(events).toHaveLength(0);
    expect(engine.state.roomStates["r1"].unlockedObjectIds).not.toContain("door_quiz");
  });

  it("submit_code for a door of the wrong lock kind is a no-op", () => {
    const { engine, events } = makeEngine();

    // Arm the QUIZ prompt, then try to submit a code to the quiz door.
    engine.dispatch({ type: "move", direction: "west" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "submit_code", objectId: "door_quiz", code: "1234" });

    expect(events.filter((e) => e.type === "lock_result")).toHaveLength(0);
  });

  it("advance_dialog with nothing in front of the player is ignored without throwing", () => {
    const { engine, events } = makeEngine();

    // Pick up the item first so the faced tile (south) is empty.
    engine.dispatch({ type: "interact" });
    events.length = 0;
    const before = engine.save();

    expect(() => engine.dispatch({ type: "advance_dialog" })).not.toThrow();
    expect(events).toHaveLength(0);
    expect(engine.state).toEqual(before);
  });

  it("interact with nothing in front of the player is a no-op", () => {
    const { engine, events } = makeEngine();

    engine.dispatch({ type: "interact" }); // picks up key (facing south)
    engine.dispatch({ type: "interact" }); // (2,3) now empty → no target

    const pickupCount = events.filter((e) => e.type === "item_picked_up").length;
    expect(pickupCount).toBe(1);
    expect(engine.state.inventory).toEqual(["key"]);
  });
});
