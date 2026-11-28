/**
 * Unit tests for movement, state, and room transitions.
 *
 * Covers (subtask 4):
 *  - Blocked moves keep position and update facing
 *  - Move counter increments only on completed moves
 *  - Locked exit keeps the player in the room
 *  - Hub-room doors arrive at the correct entry point
 *  - Per-room changes persist across revisits
 *  - Demo level fixture loads and validates cleanly
 */

import { describe, expect, it } from "vitest";
import { createInitialState, ensureRoomState } from "../state.js";
import { applyMove } from "../movement.js";
import { loadLevel } from "../loader.js";
import { validateLevel } from "../validator.js";
import { Level, Room, GameState } from "../types.js";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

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

/** Convenience: apply a sequence of direction strings to a state. */
function applyMoves(
  level: Level,
  initialState: GameState,
  directions: Array<"north" | "south" | "east" | "west">
): GameState {
  let state = initialState;
  for (const dir of directions) {
    const result = applyMove(level, state, dir);
    state = result.state;
  }
  return state;
}

// ---------------------------------------------------------------------------
// createInitialState
// ---------------------------------------------------------------------------

describe("createInitialState", () => {
  it("sets currentRoomId to the level startRoom", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 1, 1);
    const state = createInitialState(level);
    expect(state.currentRoomId).toBe("room1");
  });

  it("places the player at the level startPosition", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 3, 4);
    const state = createInitialState(level);
    expect(state.player.position).toEqual({ col: 3, row: 4 });
  });

  it("initialises moveCounter to 0", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room);
    expect(createInitialState(level).moveCounter).toBe(0);
  });

  it("sets visitedRooms to contain only the start room", () => {
    const room = makeRoom({ id: "start" });
    const level = singleRoomLevel(room);
    expect(createInitialState(level).visitedRooms).toEqual(["start"]);
  });

  it("creates an empty RoomState for the start room", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room);
    const state = createInitialState(level);
    expect(state.roomStates["room1"]).toEqual({
      removedObjectIds: [],
      unlockedObjectIds: [],
    });
  });

  it("initialises inventory and flags as empty arrays", () => {
    const room = makeRoom({ id: "room1" });
    const state = createInitialState(singleRoomLevel(room));
    expect(state.inventory).toEqual([]);
    expect(state.flags).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ensureRoomState
// ---------------------------------------------------------------------------

describe("ensureRoomState", () => {
  it("creates a new empty RoomState for a room not yet visited", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room);
    const state = createInitialState(level);
    // room2 doesn't exist in state.roomStates yet
    const rs = ensureRoomState(state, "room2");
    expect(rs).toEqual({ removedObjectIds: [], unlockedObjectIds: [] });
    expect(state.roomStates["room2"]).toBeDefined();
  });

  it("returns the existing RoomState if present", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room);
    const state = createInitialState(level);
    state.roomStates["room1"].removedObjectIds.push("obj_a");
    const rs = ensureRoomState(state, "room1");
    expect(rs.removedObjectIds).toContain("obj_a");
  });
});

// ---------------------------------------------------------------------------
// Blocked moves keep position and update facing
// ---------------------------------------------------------------------------

describe("applyMove — blocked moves", () => {
  it("does not change position when target is outside the grid (north from row 0)", () => {
    const room = makeRoom({ id: "room1", width: 5, height: 5 });
    const level = singleRoomLevel(room, 2, 0);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.player.position).toEqual({ col: 2, row: 0 });
  });

  it("updates facing to north even when blocked by grid edge", () => {
    const room = makeRoom({ id: "room1", width: 5, height: 5 });
    const level = singleRoomLevel(room, 2, 0);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.type).toBe("blocked");
    expect(result.state.player.facing).toBe("north");
  });

  it("does not change position when target is a wall", () => {
    const room = makeRoom({
      id: "room1",
      walls: [{ col: 2, row: 1 }],
    });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.player.position).toEqual({ col: 2, row: 2 });
    expect(result.type).toBe("blocked");
  });

  it("updates facing to north even when blocked by a wall", () => {
    const room = makeRoom({ id: "room1", walls: [{ col: 2, row: 1 }] });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.player.facing).toBe("north");
  });

  it("updates facing on successive blocked moves in different directions", () => {
    const room = makeRoom({ id: "room1", width: 1, height: 1 });
    const level = singleRoomLevel(room, 0, 0);
    let state = createInitialState(level);
    for (const dir of ["east", "west", "south", "north"] as const) {
      const result = applyMove(level, state, dir);
      expect(result.state.player.facing).toBe(dir);
      state = result.state;
    }
  });

  it("does not change position when target has a solid (non-door) object", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        { id: "note1", type: "note", position: { col: 3, row: 2 }, variants: [{ text: "hi" }] },
      ],
    });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.state.player.position).toEqual({ col: 2, row: 2 });
    expect(result.type).toBe("blocked");
  });

  it("does not change position when target has an item object", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        { id: "k1", type: "item", position: { col: 3, row: 2 }, name: "Key", description: "A key" },
      ],
    });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.state.player.position).toEqual({ col: 2, row: 2 });
    expect(result.type).toBe("blocked");
  });
});

// ---------------------------------------------------------------------------
// Move counter increments only on completed moves
// ---------------------------------------------------------------------------

describe("applyMove — move counter", () => {
  it("increments counter by 1 on a successful move", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.state.moveCounter).toBe(1);
  });

  it("does NOT increment counter on a blocked move (grid edge)", () => {
    const room = makeRoom({ id: "room1", width: 5, height: 5 });
    const level = singleRoomLevel(room, 0, 0);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.moveCounter).toBe(0);
  });

  it("does NOT increment counter on a blocked move (wall)", () => {
    const room = makeRoom({ id: "room1", walls: [{ col: 2, row: 1 }] });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.moveCounter).toBe(0);
  });

  it("counter after a mix of blocked and successful moves equals completed moves", () => {
    // 5x5 room, start at (0,4) — south edge
    const room = makeRoom({ id: "room1", width: 5, height: 5 });
    const level = singleRoomLevel(room, 0, 4);
    let state = createInitialState(level);
    state = applyMove(level, state, "south").state; // blocked (south edge)
    state = applyMove(level, state, "north").state; // move 1 → (0,3)
    state = applyMove(level, state, "north").state; // move 2 → (0,2)
    state = applyMove(level, state, "north").state; // move 3 → (0,1)
    state = applyMove(level, state, "south").state; // blocked? no — (0,2) is free; move 4 → update test
    // Actually: start (0,4), blocked south, move north×3 → (0,1), move south back to (0,2)
    // That's 4 successful moves. Let's keep it simple: check counter == 3 after exactly 3 unblocked moves.
    // Reset: start at (0,0), try 4 blocked moves then 3 successful
    const room2 = makeRoom({ id: "r2", width: 5, height: 5 });
    const level2 = singleRoomLevel(room2, 0, 0);
    let s2 = createInitialState(level2);
    s2 = applyMove(level2, s2, "north").state; // blocked (row 0, north blocked)
    s2 = applyMove(level2, s2, "west").state;  // blocked (col 0, west blocked)
    s2 = applyMove(level2, s2, "south").state; // move 1 → (0,1)
    s2 = applyMove(level2, s2, "south").state; // move 2 → (0,2)
    s2 = applyMove(level2, s2, "east").state;  // move 3 → (1,2)
    expect(s2.moveCounter).toBe(3);
  });

  it("counter is never negative", () => {
    const room = makeRoom({ id: "room1", width: 1, height: 1 });
    const level = singleRoomLevel(room, 0, 0);
    let state = createInitialState(level);
    for (const dir of ["north", "south", "east", "west"] as const) {
      state = applyMove(level, state, dir).state;
    }
    expect(state.moveCounter).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// Successful movement
// ---------------------------------------------------------------------------

describe("applyMove — successful movement", () => {
  it("moves player one tile east", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.state.player.position).toEqual({ col: 3, row: 2 });
    expect(result.type).toBe("moved");
  });

  it("moves player one tile north", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 2, 3);
    const state = createInitialState(level);
    const result = applyMove(level, state, "north");
    expect(result.state.player.position).toEqual({ col: 2, row: 2 });
  });

  it("moves player exactly one tile per dispatch (at most one tile)", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    const before = state.player.position;
    const after = result.state.player.position;
    const manhattan = Math.abs(after.col - before.col) + Math.abs(after.row - before.row);
    expect(manhattan).toBeLessThanOrEqual(1);
  });

  it("updates facing on a successful move", () => {
    const room = makeRoom({ id: "room1" });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "west");
    expect(result.state.player.facing).toBe("west");
  });

  it("allows walking through unlocked alcove door (no lock, no targetRoom)", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        { id: "alcove_door", type: "door", position: { col: 3, row: 2 } },
      ],
    });
    const level = singleRoomLevel(room, 2, 2);
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.type).toBe("moved");
    expect(result.state.player.position).toEqual({ col: 3, row: 2 });
  });
});

// ---------------------------------------------------------------------------
// Locked exit keeps the player in the room
// ---------------------------------------------------------------------------

describe("applyMove — locked exit keeps player in room", () => {
  it("blocks movement onto a locked exit", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        {
          id: "locked_door",
          type: "door",
          position: { col: 3, row: 2 },
          targetRoom: "room2",
          targetEntryPoint: "from_room1",
          lock: { type: "item", requiredItemId: "key1", lockedMessage: "It's locked." },
        },
      ],
    });
    const room2 = makeRoom({
      id: "room2",
      entryPoints: [{ name: "from_room1", position: { col: 1, row: 1 } }],
    });
    const level: Level = {
      startRoom: "room1",
      startPosition: { col: 2, row: 2 },
      rooms: [room, room2],
    };
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.type).toBe("blocked");
    expect(result.state.currentRoomId).toBe("room1");
    expect(result.state.player.position).toEqual({ col: 2, row: 2 });
  });

  it("allows movement onto an unlocked exit (door with lock in unlockedObjectIds)", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        {
          id: "once_locked",
          type: "door",
          position: { col: 3, row: 2 },
          targetRoom: "room2",
          targetEntryPoint: "from_room1",
          lock: { type: "item", requiredItemId: "key1", lockedMessage: "Locked." },
        },
      ],
      entryPoints: [{ name: "from_room2", position: { col: 1, row: 1 } }],
    });
    const room2 = makeRoom({
      id: "room2",
      entryPoints: [{ name: "from_room1", position: { col: 1, row: 2 } }],
      objects: [
        {
          id: "back_door",
          type: "door",
          position: { col: 1, row: 1 },
          targetRoom: "room1",
          targetEntryPoint: "from_room2",
        },
      ],
    });
    const level: Level = {
      startRoom: "room1",
      startPosition: { col: 2, row: 2 },
      rooms: [room, room2],
    };
    const state = createInitialState(level);
    // Mark the door as unlocked
    state.roomStates["room1"] = {
      removedObjectIds: [],
      unlockedObjectIds: ["once_locked"],
    };
    const result = applyMove(level, state, "east");
    expect(result.type).toBe("transitioned");
    expect(result.state.currentRoomId).toBe("room2");
  });

  it("does NOT increment counter when blocked by locked exit", () => {
    const room = makeRoom({
      id: "room1",
      objects: [
        {
          id: "ldoor",
          type: "door",
          position: { col: 3, row: 2 },
          targetRoom: "room2",
          targetEntryPoint: "ep1",
          lock: { type: "item", requiredItemId: "k1", lockedMessage: "Locked." },
        },
      ],
    });
    const room2 = makeRoom({
      id: "room2",
      entryPoints: [{ name: "ep1", position: { col: 1, row: 1 } }],
    });
    const level: Level = {
      startRoom: "room1",
      startPosition: { col: 2, row: 2 },
      rooms: [room, room2],
    };
    const state = createInitialState(level);
    const result = applyMove(level, state, "east");
    expect(result.state.moveCounter).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Room transitions — hub-room doors arrive at the correct entry point
// ---------------------------------------------------------------------------

describe("applyMove — room transitions", () => {
  /**
   * Hub level: "hub" connects to "room_a" and "room_b", each with its own
   * entry point.  Verifies the lobby scenario from the design.
   */
  function makeHubLevel(): Level {
    const hub = makeRoom({
      id: "hub",
      entryPoints: [
        { name: "ep_from_a", position: { col: 1, row: 1 } },
        { name: "ep_from_b", position: { col: 5, row: 5 } },
      ],
      objects: [
        {
          id: "door_to_a",
          type: "door",
          position: { col: 3, row: 1 },
          targetRoom: "room_a",
          targetEntryPoint: "ep_in_a",
        },
        {
          id: "door_to_b",
          type: "door",
          position: { col: 3, row: 5 },
          targetRoom: "room_b",
          targetEntryPoint: "ep_in_b",
        },
      ],
    });
    const roomA = makeRoom({
      id: "room_a",
      entryPoints: [{ name: "ep_in_a", position: { col: 1, row: 3 } }],
      objects: [
        {
          id: "door_a_to_hub",
          type: "door",
          position: { col: 3, row: 3 },
          targetRoom: "hub",
          targetEntryPoint: "ep_from_a",
        },
      ],
    });
    const roomB = makeRoom({
      id: "room_b",
      entryPoints: [{ name: "ep_in_b", position: { col: 1, row: 3 } }],
      objects: [
        {
          id: "door_b_to_hub",
          type: "door",
          position: { col: 3, row: 3 },
          targetRoom: "hub",
          targetEntryPoint: "ep_from_b",
        },
      ],
    });
    return {
      startRoom: "hub",
      startPosition: { col: 2, row: 3 },
      rooms: [hub, roomA, roomB],
    };
  }

  it("stepping on exit moves player to the entry point named by that exit", () => {
    const level = makeHubLevel();
    const state = createInitialState(level);
    // door_to_a is at (3,1); player starts at (2,3)
    // Navigate to (2,1) then step east to (3,1)
    let s = state;
    s = applyMoves(level, s, ["north", "north", "east"]);
    expect(s.currentRoomId).toBe("room_a");
    expect(s.player.position).toEqual({ col: 1, row: 3 }); // ep_in_a
  });

  it("hub doors to room_a and room_b arrive at their respective entry points", () => {
    const level = makeHubLevel();

    // Go to room_a via hub door_to_a
    const stateA = applyMoves(level, createInitialState(level), ["north", "north", "east"]);
    expect(stateA.currentRoomId).toBe("room_a");
    expect(stateA.player.position).toEqual({ col: 1, row: 3 }); // ep_in_a

    // Go to room_b via hub door_to_b
    // door_to_b is at (3,5); start at (2,3), go south south east
    const stateB = applyMoves(level, createInitialState(level), ["south", "south", "east"]);
    expect(stateB.currentRoomId).toBe("room_b");
    expect(stateB.player.position).toEqual({ col: 1, row: 3 }); // ep_in_b
  });

  it("room_a → hub arrives at ep_from_a (not ep_from_b)", () => {
    const level = makeHubLevel();
    // Enter room_a first
    let s = applyMoves(level, createInitialState(level), ["north", "north", "east"]);
    expect(s.currentRoomId).toBe("room_a");
    // door_a_to_hub is at (3,3); player is at ep_in_a = (1,3). Go east east.
    s = applyMoves(level, s, ["east", "east"]);
    expect(s.currentRoomId).toBe("hub");
    expect(s.player.position).toEqual({ col: 1, row: 1 }); // ep_from_a
  });

  it("room transition records target room as visited (firstVisit)", () => {
    const level = makeHubLevel();
    const state = applyMoves(level, createInitialState(level), ["north", "north", "east"]);
    expect(state.visitedRooms).toContain("room_a");
  });

  it("room_a does not appear in visitedRooms before entering", () => {
    const level = makeHubLevel();
    const state = createInitialState(level);
    expect(state.visitedRooms).not.toContain("room_a");
  });

  it("currentRoomId changes on transition", () => {
    const level = makeHubLevel();
    const state = applyMoves(level, createInitialState(level), ["north", "north", "east"]);
    expect(state.currentRoomId).toBe("room_a");
  });
});

// ---------------------------------------------------------------------------
// Per-room changes persist across revisits
// ---------------------------------------------------------------------------

describe("per-room changes persist across revisits", () => {
  function makePersistenceLevel(): Level {
    const hub = makeRoom({
      id: "hub",
      entryPoints: [{ name: "ep_from_side", position: { col: 1, row: 3 } }],
      objects: [
        {
          id: "door_hub_to_side",
          type: "door",
          position: { col: 3, row: 3 },
          targetRoom: "side",
          targetEntryPoint: "ep_in_side",
        },
      ],
    });
    const side = makeRoom({
      id: "side",
      entryPoints: [{ name: "ep_in_side", position: { col: 1, row: 3 } }],
      objects: [
        {
          id: "door_side_to_hub",
          type: "door",
          position: { col: 3, row: 3 },
          targetRoom: "hub",
          targetEntryPoint: "ep_from_side",
        },
      ],
    });
    return {
      startRoom: "hub",
      startPosition: { col: 2, row: 3 },
      rooms: [hub, side],
    };
  }

  it("removedObjectIds in a room persist after leaving and returning", () => {
    const level = makePersistenceLevel();
    let state = createInitialState(level);

    // Go to side room
    state = applyMoves(level, state, ["east"]); // step onto door_hub_to_side at (3,3)
    expect(state.currentRoomId).toBe("side");

    // Simulate removing an object in side room
    ensureRoomState(state, "side").removedObjectIds.push("some_item");

    // Go back to hub
    state = applyMoves(level, state, ["east", "east"]); // step onto door_side_to_hub
    expect(state.currentRoomId).toBe("hub");

    // Return to side
    state = applyMoves(level, state, ["east", "east"]); // step onto door_hub_to_side again
    expect(state.currentRoomId).toBe("side");

    // The removal must still be there
    expect(state.roomStates["side"].removedObjectIds).toContain("some_item");
  });

  it("unlockedObjectIds in a room persist after leaving and returning", () => {
    const level = makePersistenceLevel();
    let state = createInitialState(level);

    // Visit side room
    state = applyMoves(level, state, ["east"]);
    expect(state.currentRoomId).toBe("side");

    // Simulate unlocking an object in side
    ensureRoomState(state, "side").unlockedObjectIds.push("lock_obj");

    // Leave and return
    state = applyMoves(level, state, ["east", "east"]);
    expect(state.currentRoomId).toBe("hub");
    state = applyMoves(level, state, ["east", "east"]);
    expect(state.currentRoomId).toBe("side");

    expect(state.roomStates["side"].unlockedObjectIds).toContain("lock_obj");
  });

  it("visitedRooms does not shrink across transitions", () => {
    const level = makePersistenceLevel();
    let state = createInitialState(level);

    state = applyMoves(level, state, ["east"]);
    const visitedAfterFirstEnter = [...state.visitedRooms];

    state = applyMoves(level, state, ["east", "east"]);
    state = applyMoves(level, state, ["east", "east"]);

    // All rooms visited during first visit must still be in visitedRooms
    for (const r of visitedAfterFirstEnter) {
      expect(state.visitedRooms).toContain(r);
    }
  });
});

// ---------------------------------------------------------------------------
// Demo level fixture
// ---------------------------------------------------------------------------

describe("demo level fixture", () => {
  const demoJson = readFileSync(
    join(__dirname, "../fixtures/demo-level.json"),
    "utf-8"
  );

  it("loads without throwing", () => {
    expect(() => loadLevel(demoJson, "demo-level.json")).not.toThrow();
  });

  it("produces zero validation errors", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    const findings = validateLevel(level);
    const errors = findings.filter((f) => f.severity === "error");
    expect(errors).toHaveLength(0);
  });

  it("has three rooms: lobby, east_wing, north_room", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    const ids = level.rooms.map((r) => r.id);
    expect(ids).toContain("lobby");
    expect(ids).toContain("east_wing");
    expect(ids).toContain("north_room");
  });

  it("preserves optional fields (introLines, winTextLines, hudObjectives)", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    expect(level.introLines).toBeDefined();
    expect(level.winTextLines).toBeDefined();
    expect(level.hudObjectives).toBeDefined();
  });

  it("player can walk in lobby and cross the unlocked exit to east_wing", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    const state = createInitialState(level);
    // Start: (2,2) in lobby. door_to_east is at (5,2). Walk east 3 times.
    const after = applyMoves(level, state, ["east", "east", "east"]);
    expect(after.currentRoomId).toBe("east_wing");
    // Landing on from_lobby entry point (1,3)
    expect(after.player.position).toEqual({ col: 1, row: 3 });
  });

  it("player can return from east_wing to lobby via door_east_to_lobby", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    let state = createInitialState(level);
    // Enter east_wing
    state = applyMoves(level, state, ["east", "east", "east"]);
    expect(state.currentRoomId).toBe("east_wing");
    // door_east_to_lobby is at (1,2). Player landed at (1,3). Go north once.
    state = applyMoves(level, state, ["north"]);
    expect(state.currentRoomId).toBe("lobby");
    // Landing on from_east_wing entry point (5,3)
    expect(state.player.position).toEqual({ col: 5, row: 3 });
  });

  it("player can reach north_room via lobby door_to_north", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    const state = createInitialState(level);
    // Start (2,2). door_to_north is at (3,5). Go south 3 times then east once.
    const after = applyMoves(level, state, ["south", "south", "south", "east"]);
    expect(after.currentRoomId).toBe("north_room");
  });

  it("north_room locked return door blocks movement", () => {
    const level = loadLevel(demoJson, "demo-level.json");
    let state = createInitialState(level);
    // Enter north_room
    state = applyMoves(level, state, ["south", "south", "south", "east"]);
    expect(state.currentRoomId).toBe("north_room");
    // Player landed at from_lobby_north (3,5). door_north_to_lobby is at (3,4).
    // Try moving north — should be blocked.
    const result = applyMove(level, state, "north");
    expect(result.type).toBe("blocked");
    expect(result.state.currentRoomId).toBe("north_room");
  });
});
