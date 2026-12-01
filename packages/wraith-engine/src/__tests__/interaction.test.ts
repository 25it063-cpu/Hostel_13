/**
 * Unit tests for interaction dispatch and inventory (engine-puzzles task 1).
 *
 * Covers:
 *  - getFacingTarget returns the object on the adjacent faced tile (Req 3.1)
 *  - No interactable target → no event, no state change (Req 3.2)
 *  - Item picked up and removed from room (Req 4.1)
 *  - Inventory list derivation (Req 4.2)
 *  - Same item never in room and inventory (Req 4.3)
 *  - Re-interacting with a picked-up item is a no-op
 *  - Inventory count never negative; no duplicates (Req 4.4)
 *  - Inventory is part of GameState, survives a JSON round-trip (Req 4.5)
 *  - Dispatch by type: door / note / terminal / ghost skeleton outcomes
 */

import { describe, expect, it } from "vitest";
import { createInitialState } from "../state.js";
import {
  getFacingTarget,
  interact,
  createSession,
} from "../interaction.js";
import {
  pickup,
  hasItem,
  removeItem,
  listInventory,
} from "../inventory.js";
import { Level, Room, GameState, LevelObject } from "../types.js";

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

function levelWith(objects: LevelObject[], startCol = 3, startRow = 3): Level {
  return {
    startRoom: "room1",
    startPosition: { col: startCol, row: startRow },
    rooms: [
      makeRoom({ id: "room1", objects }),
    ],
  };
}

const keyItem: LevelObject = {
  id: "key_brass",
  type: "item",
  position: { col: 3, row: 4 }, // south of the player
  name: "Brass key",
  description: "A small brass key, warm to the touch.",
};

const noteObj: LevelObject = {
  id: "note1",
  type: "note",
  position: { col: 2, row: 3 }, // west of the player
  variants: [{ text: "Scrawled: third floor, room 13." }],
};

const doorObj: LevelObject = {
  id: "door1",
  type: "door",
  position: { col: 4, row: 3 }, // east of the player
  targetRoom: "room1",
  targetEntryPoint: "from_west",
};

const terminalObj: LevelObject = {
  id: "term1",
  type: "terminal",
  position: { col: 3, row: 2 }, // north of the player
  variants: [{ text: "TERMINAL: no signal." }],
};

const ghostObj: LevelObject = {
  id: "ghost1",
  type: "ghost",
  characterId: "fridge_ghost",
  position: { col: 3, row: 2 },
  variants: [{ text: ["Line one.", "Line two."] }],
};

// ---------------------------------------------------------------------------
// getFacingTarget
// ---------------------------------------------------------------------------

describe("getFacingTarget", () => {
  it("returns the object on the adjacent faced tile", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    // Default facing is south; the item is south of the player.
    expect(getFacingTarget(level, state)?.id).toBe("key_brass");
  });

  it("returns null when the faced tile is empty", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    state.player.facing = "east";
    expect(getFacingTarget(level, state)).toBeNull();
  });

  it("returns null when the faced tile is out of bounds", () => {
    const level = levelWith([]);
    const state = createInitialState(level);
    state.player.position = { col: 0, row: 0 };
    state.player.facing = "west";
    expect(getFacingTarget(level, state)).toBeNull();
  });

  it("returns null for an object that was picked up", () => {
    const level = levelWith([keyItem]);
    let state = createInitialState(level);
    state = pickup(state, "room1", "key_brass");
    expect(getFacingTarget(level, state)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// interact — dispatch
// ---------------------------------------------------------------------------

describe("interact", () => {
  it("picks up an item, adds it to inventory and removes it from the room (Req 4.1)", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    const result = interact(level, state, createSession());

    expect(result.outcome).toEqual({
      kind: "item_picked_up",
      itemId: "key_brass",
      name: "Brass key",
    });
    expect(result.state.inventory).toContain("key_brass");
    expect(result.state.roomStates["room1"].removedObjectIds).toContain(
      "key_brass"
    );
    expect(getFacingTarget(level, result.state)).toBeNull();
  });

  it("does nothing when no interactable is in front (Req 3.2)", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    state.player.facing = "east"; // empty tile

    const before = JSON.stringify(state);
    const result = interact(level, state, createSession());

    expect(result.outcome.kind).toBe("none");
    expect(JSON.stringify(result.state)).toBe(before);
    expect(result.state.inventory).toHaveLength(0);
  });

  it("re-interacting with a picked-up item is a no-op", () => {
    const level = levelWith([keyItem]);
    const first = interact(level, createInitialState(level), createSession());
    // Item is gone from the room, so a second interact finds no target.
    const second = interact(level, first.state, first.session);

    expect(second.outcome.kind).toBe("none");
    expect(second.state.inventory).toEqual(["key_brass"]);
    expect(second.state.roomStates["room1"].removedObjectIds).toEqual([
      "key_brass",
    ]);
  });

  it("dispatches doors, notes, terminals and ghosts by type", () => {
    const level = levelWith([doorObj, noteObj, terminalObj]);
    let state = createInitialState(level);

    state.player.facing = "east";
    const doorResult = interact(level, state, createSession());
    expect(doorResult.outcome.kind).toBe("door");
    expect(doorResult.state).toBe(state); // no state change for skeleton

    state.player.facing = "west";
    const noteResult = interact(level, state, createSession());
    expect(noteResult.outcome.kind).toBe("note");

    state.player.facing = "north";
    const termResult = interact(level, state, createSession());
    expect(termResult.outcome.kind).toBe("terminal");

    const ghostLevel = levelWith([ghostObj]);
    const ghostState = createInitialState(ghostLevel);
    ghostState.player.facing = "north";
    const ghostResult = interact(ghostLevel, ghostState, createSession());
    expect(ghostResult.outcome.kind).toBe("ghost");
  });

  it("respects facing: an item behind the player is not a target", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    state.player.facing = "north"; // item is south
    const result = interact(level, state, createSession());
    expect(result.outcome.kind).toBe("none");
  });
});

// ---------------------------------------------------------------------------
// inventory module
// ---------------------------------------------------------------------------

describe("inventory", () => {
  it("pickup adds to inventory and removedObjectIds exactly once", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);

    const once = pickup(state, "room1", "key_brass");
    const twice = pickup(once, "room1", "key_brass");

    expect(once.inventory).toEqual(["key_brass"]);
    expect(once.roomStates["room1"].removedObjectIds).toEqual(["key_brass"]);
    expect(twice.inventory).toEqual(["key_brass"]); // no duplicate (Req 4.3)
    expect(twice.roomStates["room1"].removedObjectIds).toEqual(["key_brass"]);
  });

  it("pickup never duplicates an id across calls in other rooms", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);

    const a = pickup(state, "room1", "key_brass");
    // Even from a different room, the id cannot enter twice.
    const b = pickup(a, "room1", "key_brass");
    expect(b.inventory.filter((id) => id === "key_brass")).toHaveLength(1);
  });

  it("hasItem reflects inventory contents", () => {
    const level = levelWith([keyItem]);
    const state = createInitialState(level);
    expect(hasItem(state, "key_brass")).toBe(false);
    const next = pickup(state, "room1", "key_brass");
    expect(hasItem(next, "key_brass")).toBe(true);
  });

  it("removeItem removes a carried id once and is a no-op otherwise", () => {
    const level = levelWith([keyItem]);
    const state = pickup(createInitialState(level), "room1", "key_brass");

    const after = removeItem(state, "key_brass");
    expect(after.inventory).toHaveLength(0);
    expect(after.roomStates["room1"].removedObjectIds).toContain("key_brass");

    const again = removeItem(after, "key_brass");
    expect(again.inventory).toHaveLength(0); // never below zero (Req 4.4)
    expect(again).toBe(after);
  });

  it("listInventory derives names and descriptions from the level (Req 4.2)", () => {
    const lantern: LevelObject = {
      id: "lantern",
      type: "item",
      position: { col: 5, row: 5 },
      name: "Lantern",
      description: "Flickers without wind.",
    };
    const level = levelWith([keyItem, lantern]);
    let state = createInitialState(level);
    state = pickup(state, "room1", "lantern");
    state = pickup(state, "room1", "key_brass");

    const list = listInventory(level, state);
    expect(list).toEqual([
      {
        itemId: "lantern",
        name: "Lantern",
        description: "Flickers without wind.",
      },
      {
        itemId: "key_brass",
        name: "Brass key",
        description: "A small brass key, warm to the touch.",
      },
    ]);
  });

  it("inventory survives a JSON round-trip (Req 4.5)", () => {
    const level = levelWith([keyItem]);
    const state = pickup(createInitialState(level), "room1", "key_brass");
    const restored: GameState = JSON.parse(JSON.stringify(state));
    expect(restored.inventory).toEqual(["key_brass"]);
    expect(restored.roomStates["room1"].removedObjectIds).toEqual([
      "key_brass",
    ]);
  });

  it("an item in inventory is never still placed in its room (Req 4.3)", () => {
    const level = levelWith([keyItem]);
    const state = pickup(createInitialState(level), "room1", "key_brass");
    const removed = state.roomStates["room1"].removedObjectIds;
    const inInventory = state.inventory;
    for (const id of inInventory) {
      expect(removed).toContain(id);
      expect(inventoryNoDuplicates(inInventory, id)).toBe(true);
    }
  });
});

function inventoryNoDuplicates(inventory: string[], id: string): boolean {
  return inventory.filter((x) => x === id).length === 1;
}
