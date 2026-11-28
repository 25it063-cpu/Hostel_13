/**
 * Unit tests for createEngineWorld — Task 6
 *
 * Covers:
 *  - createEngineWorld rejects levels with structural errors
 *  - dispatch(move) emits events and updates state
 *  - dispatch with unknown action is a no-op
 *  - save/restore preserves all state fields
 *  - restore with unknown currentRoomId throws StateError
 *  - restart returns to initial state after arbitrary sequences
 *  - on() returns an unsubscribe function
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.3, 6.4
 */

import { describe, expect, it, vi } from "vitest";
import { createEngineWorld } from "../engine.js";
import { createInitialState } from "../state.js";
import { Level, Room, GameState, StateError, LoadError, WraithEvent } from "../types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoom(overrides: Partial<Room> & Pick<Room, "id">): Room {
  return {
    width: 7,
    height: 7,
    walls: [],
    objects: [],
    entryPoints: [],
    ...overrides,
  };
}

/** Build a minimal valid single-room level. */
function singleRoomLevel(room: Room, startCol = 2, startRow = 2): Level {
  return {
    startRoom: room.id,
    startPosition: { col: startCol, row: startRow },
    rooms: [room],
  };
}

/**
 * A simple two-room level.
 * room_a connects to room_b via door_ab at (5,2).
 * room_b connects back to room_a via door_ba at (1,2).
 */
function twoRoomLevel(): Level {
  const roomA = makeRoom({
    id: "room_a",
    entryPoints: [{ name: "from_b", position: { col: 1, row: 3 } }],
    objects: [
      {
        id: "door_ab",
        type: "door",
        position: { col: 5, row: 2 },
        targetRoom: "room_b",
        targetEntryPoint: "from_a",
      },
    ],
  });
  const roomB = makeRoom({
    id: "room_b",
    entryPoints: [{ name: "from_a", position: { col: 1, row: 2 } }],
    objects: [
      {
        id: "door_ba",
        type: "door",
        position: { col: 5, row: 2 },
        targetRoom: "room_a",
        targetEntryPoint: "from_b",
      },
    ],
  });
  return {
    startRoom: "room_a",
    startPosition: { col: 2, row: 2 },
    rooms: [roomA, roomB],
  };
}

// ---------------------------------------------------------------------------
// createEngineWorld — validation gating
// ---------------------------------------------------------------------------

describe("createEngineWorld — validation gating", () => {
  it("creates successfully for a valid level", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    expect(() => createEngineWorld(level)).not.toThrow();
  });

  it("throws LoadError when the level has structural errors", () => {
    const room = makeRoom({ id: "r1" });
    // Place an object outside the grid to trigger an error
    room.objects = [
      { id: "out_obj", type: "item", position: { col: 100, row: 100 }, name: "X", description: "Y" },
    ];
    const level = singleRoomLevel(room);
    expect(() => createEngineWorld(level)).toThrow(LoadError);
  });

  it("throws LoadError mentioning the number of errors", () => {
    const room = makeRoom({ id: "r1" });
    room.objects = [
      { id: "oob1", type: "item", position: { col: 100, row: 0 }, name: "A", description: "a" },
      { id: "oob2", type: "item", position: { col: 0, row: 100 }, name: "B", description: "b" },
    ];
    const level = singleRoomLevel(room);
    let threw = false;
    try {
      createEngineWorld(level);
    } catch (e) {
      threw = true;
      expect(e).toBeInstanceOf(LoadError);
      expect((e as LoadError).message).toMatch(/structural error/);
    }
    expect(threw).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// dispatch — move actions
// ---------------------------------------------------------------------------

describe("dispatch — move actions", () => {
  it("moves the player one tile and emits move_completed", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.dispatch({ type: "move", direction: "east" });

    expect(engine.state.player.position).toEqual({ col: 3, row: 2 });
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: "move_completed",
      from: { col: 2, row: 2 },
      to: { col: 3, row: 2 },
    });
  });

  it("emits move_blocked when the move is out of bounds", () => {
    const room = makeRoom({ id: "r1", width: 5, height: 5 });
    const level = singleRoomLevel(room, 0, 0);
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.dispatch({ type: "move", direction: "north" });

    expect(engine.state.player.position).toEqual({ col: 0, row: 0 });
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("move_blocked");
  });

  it("emits move_blocked when the move hits a wall", () => {
    const room = makeRoom({ id: "r1", walls: [{ col: 2, row: 1 }] });
    const level = singleRoomLevel(room, 2, 2);
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.dispatch({ type: "move", direction: "north" });

    expect(events[0].type).toBe("move_blocked");
    expect(engine.state.player.facing).toBe("north");
  });

  it("emits room_changed on a successful room transition", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    // Walk east×3 to reach door_ab at (5,2)
    engine.dispatch({ type: "move", direction: "east" }); // (3,2)
    engine.dispatch({ type: "move", direction: "east" }); // (4,2)
    engine.dispatch({ type: "move", direction: "east" }); // (5,2) → transition

    expect(engine.state.currentRoomId).toBe("room_b");
    const roomChangedEvent = events.find((e) => e.type === "room_changed");
    expect(roomChangedEvent).toBeDefined();
    expect((roomChangedEvent as Extract<WraithEvent, { type: "room_changed" }>).roomId).toBe("room_b");
    expect((roomChangedEvent as Extract<WraithEvent, { type: "room_changed" }>).firstVisit).toBe(true);
  });

  it("firstVisit is false when returning to an already-visited room", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    // Enter room_b
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" }); // now in room_b

    // Return to room_a via door_ba at (5,2) in room_b
    // Player landed at from_a = (1,2). Walk east×4.
    engine.dispatch({ type: "move", direction: "east" }); // (2,2)
    engine.dispatch({ type: "move", direction: "east" }); // (3,2)
    engine.dispatch({ type: "move", direction: "east" }); // (4,2)
    engine.dispatch({ type: "move", direction: "east" }); // (5,2) → back to room_a

    const roomChangedEvents = events.filter((e) => e.type === "room_changed") as Array<
      Extract<WraithEvent, { type: "room_changed" }>
    >;
    expect(roomChangedEvents.length).toBeGreaterThanOrEqual(2);
    const returnEvent = roomChangedEvents[roomChangedEvents.length - 1];
    expect(returnEvent.roomId).toBe("room_a");
    expect(returnEvent.firstVisit).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// dispatch — restart action
// ---------------------------------------------------------------------------

describe("dispatch — restart action", () => {
  it("restores the initial state via dispatch({ type: 'restart' })", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const initial = engine.save();

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "south" });
    expect(engine.state.player.position).not.toEqual(initial.player.position);

    engine.dispatch({ type: "restart" });
    expect(engine.state).toEqual(initial);
  });

  it("emits state_changed on restart dispatch", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.dispatch({ type: "restart" });

    expect(events.some((e) => e.type === "state_changed")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// dispatch — unknown / unhandled action types
// ---------------------------------------------------------------------------

describe("dispatch — unknown action is a no-op", () => {
  it("ignores interact without mutating state (Requirement 6.3)", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const before = engine.save();

    engine.dispatch({ type: "interact" });

    expect(engine.state).toEqual(before);
  });

  it("ignores open_inventory without mutating state (Requirement 6.3)", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const before = engine.save();

    engine.dispatch({ type: "open_inventory" });

    expect(engine.state).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// save / restore
// ---------------------------------------------------------------------------

describe("save / restore", () => {
  it("save returns a deep copy — mutating the saved object does not affect engine state", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const saved = engine.save();

    // Mutate the saved snapshot
    saved.player.position.col = 999;

    // Engine state should not be affected
    expect(engine.state.player.position.col).toBe(2);
  });

  it("restore preserves currentRoomId", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);

    // Move to room_b
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.currentRoomId).toBe("room_b");

    const saved = engine.save();

    // Restart to reset, then restore
    engine.restart();
    expect(engine.state.currentRoomId).toBe("room_a");

    engine.restore(saved);
    expect(engine.state.currentRoomId).toBe("room_b");
  });

  it("restore preserves player position and facing", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "south" });
    const saved = engine.save();

    engine.restart();
    engine.restore(saved);

    expect(engine.state.player.position).toEqual(saved.player.position);
    expect(engine.state.player.facing).toEqual(saved.player.facing);
  });

  it("restore preserves moveCounter", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    const saved = engine.save();
    const savedCounter = saved.moveCounter;

    engine.restart();
    engine.restore(saved);

    expect(engine.state.moveCounter).toBe(savedCounter);
  });

  it("restore preserves visitedRooms", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    const saved = engine.save();
    expect(saved.visitedRooms).toContain("room_b");

    engine.restart();
    engine.restore(saved);

    expect(engine.state.visitedRooms).toContain("room_b");
  });

  it("restore preserves roomStates", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    // Inject a mutation by peeking at state (via save/restore only — no direct write).
    // We simulate by saving, modifying the clone, and restoring it.
    const saved = engine.save();
    saved.roomStates["r1"].removedObjectIds.push("test_obj");
    saved.roomStates["r1"].unlockedObjectIds.push("test_lock");

    engine.restore(saved);

    expect(engine.state.roomStates["r1"].removedObjectIds).toContain("test_obj");
    expect(engine.state.roomStates["r1"].unlockedObjectIds).toContain("test_lock");
  });

  it("restore emits state_changed", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const saved = engine.save();
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.restore(saved);

    expect(events.some((e) => e.type === "state_changed")).toBe(true);
  });

  it("restore throws StateError when currentRoomId does not exist in the level", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const saved = engine.save();

    // Tamper with the room id
    saved.currentRoomId = "nonexistent_room";

    expect(() => engine.restore(saved)).toThrow(StateError);
    expect(() => engine.restore(saved)).toThrow(/nonexistent_room/);
  });
});

// ---------------------------------------------------------------------------
// restart
// ---------------------------------------------------------------------------

describe("restart", () => {
  it("returns to initial state (position, room, counter, visitedRooms)", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);
    const initial = engine.save();

    // Cross to room_b and move around
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "south" });

    engine.restart();

    expect(engine.state).toEqual(initial);
  });

  it("restart resets moveCounter to 0", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.moveCounter).toBe(2);

    engine.restart();
    expect(engine.state.moveCounter).toBe(0);
  });

  it("restart resets visitedRooms to only the start room", () => {
    const level = twoRoomLevel();
    const engine = createEngineWorld(level);

    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.visitedRooms).toContain("room_b");

    engine.restart();
    expect(engine.state.visitedRooms).toEqual(["room_a"]);
  });

  it("repeated restart always produces the same initial state", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const initial = engine.save();

    for (let i = 0; i < 3; i++) {
      engine.dispatch({ type: "move", direction: "east" });
      engine.dispatch({ type: "move", direction: "south" });
      engine.restart();
      expect(engine.state).toEqual(initial);
    }
  });

  it("emits state_changed on restart", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    engine.on((e) => events.push(e));

    engine.restart();

    expect(events.some((e) => e.type === "state_changed")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// on() — event subscription
// ---------------------------------------------------------------------------

describe("on() — event subscription", () => {
  it("returns an unsubscribe function that stops further events", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const events: WraithEvent[] = [];
    const unsub = engine.on((e) => events.push(e));

    engine.dispatch({ type: "move", direction: "east" });
    expect(events).toHaveLength(1);

    unsub();

    engine.dispatch({ type: "move", direction: "east" });
    expect(events).toHaveLength(1); // no new events after unsubscribe
  });

  it("supports multiple simultaneous listeners", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);
    const a: WraithEvent[] = [];
    const b: WraithEvent[] = [];
    engine.on((e) => a.push(e));
    engine.on((e) => b.push(e));

    engine.dispatch({ type: "move", direction: "east" });

    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// state read-only exposure
// ---------------------------------------------------------------------------

describe("state is read-only snapshot", () => {
  it("state property reflects the current state after each dispatch", () => {
    const level = singleRoomLevel(makeRoom({ id: "r1" }));
    const engine = createEngineWorld(level);

    expect(engine.state.moveCounter).toBe(0);
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.moveCounter).toBe(1);
    engine.dispatch({ type: "move", direction: "east" });
    expect(engine.state.moveCounter).toBe(2);
  });
});
