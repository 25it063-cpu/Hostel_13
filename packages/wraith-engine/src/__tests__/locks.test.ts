/**
 * Unit tests for locks (engine-puzzles task 2).
 *
 * Covers:
 *  - Item lock with and without the required item; consumed true/false (Req 5.1)
 *  - Code lock correct/incorrect, multi-length codes (Req 5.2)
 *  - Question lock correct/incorrect, four options, hint on wrong,
 *    unlimited retries (Req 5.3, 5.4)
 *  - Locked message with optional speaker (Req 5.5)
 *  - Unlocked ids never removed; nothing relocks (Req 5.6)
 *  - Alcove door walkable after unlock via the existing movement check (Req 5.7)
 *  - submit_code / submit_answer on non-locked or already-unlocked objects
 *    are no-ops (function level; engine wiring is task 3)
 */

import { describe, expect, it } from "vitest";
import { createInitialState } from "../state.js";
import { applyMove } from "../movement.js";
import { pickup } from "../inventory.js";
import {
  checkItemLock,
  tryCode,
  tryAnswer,
  isUnlocked,
  unlock,
} from "../locks.js";
import {
  DoorObject,
  GameState,
  ItemLock,
  Level,
  LevelObject,
  Room,
} from "../types.js";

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
    rooms: [makeRoom({ id: "room1", objects })],
  };
}

const keyItem: LevelObject = {
  id: "key_brass",
  type: "item",
  position: { col: 0, row: 0 },
  name: "Brass key",
  description: "A small brass key.",
};

/** Item-locked door placed EAST of the player start (3,3). */
function itemDoor(consumed: boolean): DoorObject {
  const lock: ItemLock = {
    type: "item",
    requiredItemId: "key_brass",
    consumed,
    lockedMessage: "It needs a brass key.",
    lockedSpeaker: "The door",
  };
  return {
    id: "door_item",
    type: "door",
    position: { col: 4, row: 3 },
    lock,
  };
}

function codeDoor(correctCode: string, id = "door_code", targetRoom = "room1"): DoorObject {
  return {
    id,
    type: "door",
    position: { col: 4, row: 3 },
    targetRoom,
    targetEntryPoint: "entry",
    lock: {
      type: "code",
      correctCode,
      lockedMessage: "A keypad blinks.",
      lockedSpeaker: "Keypad",
      wrongMessage: "INVALID CODE",
      wrongSpeaker: "Keypad",
      answerSourceIds: [],
    },
  };
}

function questionDoor(correctIndex: 0 | 1 | 2 | 3): DoorObject {
  return {
    id: "door_q",
    type: "door",
    position: { col: 4, row: 3 },
    targetRoom: "room1",
    targetEntryPoint: "entry",
    lock: {
      type: "question",
      prompt: "Which room?",
      options: ["12", "13", "14", "15"],
      correctIndex,
      hint: "Add one to twelve.",
      lockedMessage: "The ghost wants an answer.",
      lockedSpeaker: "Ghost",
      wrongMessage: "No.",
      wrongSpeaker: "Ghost",
      answerSourceIds: [],
    },
  };
}

// ---------------------------------------------------------------------------
// Item locks (Requirement 5.1)
// ---------------------------------------------------------------------------

describe("checkItemLock", () => {
  it("stays locked without the required item and shows the locked message with speaker (Req 5.1, 5.5)", () => {
    const door = itemDoor(false);
    const state = createInitialState(levelWith([door, keyItem]));

    const result = checkItemLock(state, "room1", door);

    expect(result.kind).toBe("locked");
    if (result.kind === "locked") {
      expect(result.message).toBe("It needs a brass key.");
      expect(result.speaker).toBe("The door");
      expect(result.state).toBe(state); // unchanged
    }
    expect(isUnlocked(state, "room1", "door_item")).toBe(false);
  });

  it("unlocks when the player carries the item, and keeps it when consumed is false (Req 5.1)", () => {
    const door = itemDoor(false);
    const state = createInitialState(levelWith([door, keyItem]));
    const withKey = pickup(state, "room1", "key_brass");

    const result = checkItemLock(withKey, "room1", door);

    expect(result.kind).toBe("unlocked");
    if (result.kind === "unlocked") {
      expect(isUnlocked(result.state, "room1", "door_item")).toBe(true);
      expect(result.consumedItemId).toBeUndefined();
      expect(result.state.inventory).toContain("key_brass"); // kept
      expect(result.state.roomStates["room1"].removedObjectIds).toContain(
        "key_brass"
      );
    }
  });

  it("consumes the item when lock.consumed is true (Req 5.1)", () => {
    const door = itemDoor(true);
    const state = createInitialState(levelWith([door, keyItem]));
    const withKey = pickup(state, "room1", "key_brass");

    const result = checkItemLock(withKey, "room1", door);

    expect(result.kind).toBe("unlocked");
    if (result.kind === "unlocked") {
      expect(result.consumedItemId).toBe("key_brass");
      expect(result.state.inventory).not.toContain("key_brass");
      // The item does not reappear in the room.
      expect(
        result.state.roomStates["room1"].removedObjectIds
      ).toContain("key_brass");
    }
  });

  it("is a no-op on an already-unlocked item door (Req 5.6)", () => {
    const door = itemDoor(false);
    const state = createInitialState(levelWith([door, keyItem]));
    const withKey = pickup(state, "room1", "key_brass");
    const first = checkItemLock(withKey, "room1", door);
    if (first.kind !== "unlocked") throw new Error("expected unlock");
    // Simulate submitting again (e.g. interact while facing the door).
    const second = checkItemLock(first.state, "room1", door);
    expect(second.kind).toBe("no_op");
    // Still unlocked; never relocked.
    expect(isUnlocked(first.state, "room1", "door_item")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Code locks (Requirements 5.2, 5.4)
// ---------------------------------------------------------------------------

describe("tryCode", () => {
  it.each([
    ["7", "7"],
    ["46", "46"],
    ["1337", "1337"],
    ["0123456789", "0123456789"],
  ])("unlocks with the correct multi-length code %s (Req 5.2)", (code, entered) => {
    const door = codeDoor(code);
    const state = createInitialState(levelWith([door]));

    const result = tryCode(state, "room1", door, entered);

    expect(result.kind).toBe("unlocked");
    if (result.kind === "unlocked") {
      expect(isUnlocked(result.state, "room1", "door_code")).toBe(true);
    }
  });

  it("stays locked on a wrong code and reports the wrongMessage (Req 5.4)", () => {
    const door = codeDoor("1337");
    const state = createInitialState(levelWith([door]));

    const result = tryCode(state, "room1", door, "7331");

    expect(result.kind).toBe("locked");
    if (result.kind === "locked") {
      expect(result.message).toBe("INVALID CODE");
      expect(result.speaker).toBe("Keypad");
      expect(result.hint).toBeUndefined(); // hints are for questions only
    }
    expect(isUnlocked(state, "room1", "door_code")).toBe(false);
  });

  it("allows unlimited retries: many wrong codes then the right one (Req 5.4)", () => {
    const door = codeDoor("42");
    let state = createInitialState(levelWith([door]));

    for (let i = 0; i < 50; i++) {
      const wrong = tryCode(state, "room1", door, String(1000 + i));
      expect(wrong.kind).toBe("locked");
      if (wrong.kind === "locked") {
        expect(isUnlocked(wrong.state, "room1", "door_code")).toBe(false);
        // No state change on a wrong attempt; retries never accumulate.
        expect(wrong.state).toBe(state);
      }
    }

    const right = tryCode(state, "room1", door, "42");
    expect(right.kind).toBe("unlocked");
    if (right.kind === "unlocked") {
      expect(right.state.roomStates["room1"].unlockedObjectIds).toEqual([
        "door_code",
      ]);
    }
  });

  it("is a no-op on a door with no code lock or already unlocked", () => {
    const plain: DoorObject = {
      id: "door_plain",
      type: "door",
      position: { col: 4, row: 3 },
    };
    const locked = codeDoor("9");
    const state = createInitialState(levelWith([locked]));
    const unlockedState = unlock(state, "room1", "door_code");

    // Non-code-locked door → no-op.
    expect(tryCode(state, "room1", plain, "9").kind).toBe("no_op");
    // Already unlocked → no-op, still unlocked.
    const again = tryCode(unlockedState, "room1", locked, "9");
    expect(again.kind).toBe("no_op");
    expect(isUnlocked(unlockedState, "room1", "door_code")).toBe(true);
  });

  it("treats codes as exact strings, not numbers (Req 5.2)", () => {
    const door = codeDoor("042");
    const state = createInitialState(levelWith([door]));
    expect(tryCode(state, "room1", door, "42").kind).toBe("locked");
    expect(tryCode(state, "room1", door, "042").kind).toBe("unlocked");
  });
});

// ---------------------------------------------------------------------------
// Question locks (Requirements 5.3, 5.4)
// ---------------------------------------------------------------------------

describe("tryAnswer", () => {
  it("unlocks on the correct index among four options (Req 5.3)", () => {
    const door = questionDoor(2);
    const state = createInitialState(levelWith([door]));

    const result = tryAnswer(state, "room1", door, 2);

    expect(result.kind).toBe("unlocked");
    if (result.kind === "unlocked") {
      expect(isUnlocked(result.state, "room1", "door_q")).toBe(true);
    }
  });

  it("wrong index stays locked with wrongMessage, speaker AND hint (Req 5.4)", () => {
    const door = questionDoor(1);
    const state = createInitialState(levelWith([door]));

    const result = tryAnswer(state, "room1", door, 3);

    expect(result.kind).toBe("locked");
    if (result.kind === "locked") {
      expect(result.message).toBe("No.");
      expect(result.speaker).toBe("Ghost");
      expect(result.hint).toBe("Add one to twelve.");
    }
    expect(isUnlocked(state, "room1", "door_q")).toBe(false);
  });

  it("allows unlimited retries: wrong answers then the correct one (Req 5.4)", () => {
    const door = questionDoor(0);
    let state: GameState = createInitialState(levelWith([door]));

    for (const wrongIndex of [1, 2, 3, 1, 2, 3, 1, 2, 3]) {
      const wrong = tryAnswer(state, "room1", door, wrongIndex);
      expect(wrong.kind).toBe("locked");
      if (wrong.kind === "locked") {
        expect(isUnlocked(wrong.state, "room1", "door_q")).toBe(false);
      }
    }

    const right = tryAnswer(state, "room1", door, 0);
    expect(right.kind).toBe("unlocked");
    if (right.kind === "unlocked") {
      expect(right.state.roomStates["room1"].unlockedObjectIds).toEqual([
        "door_q",
      ]);
    }
  });

  it("is a no-op on a non-question door or an already-unlocked one", () => {
    const item = itemDoor(false);
    const question = questionDoor(0);
    const state = createInitialState(levelWith([question]));

    expect(tryAnswer(state, "room1", item, 0).kind).toBe("no_op");

    const unlockedState = unlock(state, "room1", "door_q");
    expect(tryAnswer(unlockedState, "room1", question, 0).kind).toBe("no_op");
    expect(tryAnswer(unlockedState, "room1", question, 3).kind).toBe("no_op");
    expect(isUnlocked(unlockedState, "room1", "door_q")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Monotone unlock state (Requirement 5.6)
// ---------------------------------------------------------------------------

describe("unlocked locks stay unlocked", () => {
  it("unlockedObjectIds only grows and ids are never removed (Req 5.6)", () => {
    const level = levelWith([itemDoor(false), codeDoor("1")]);
    let state = createInitialState(level);

    state = unlock(state, "room1", "door_item");
    state = unlock(state, "room1", "door_code");
    state = unlock(state, "room1", "door_item"); // idempotent

    expect(state.roomStates["room1"].unlockedObjectIds).toEqual([
      "door_item",
      "door_code",
    ]);

    // No lock operation ever removes an id: wrong attempts keep the list.
    // A still-locked code door rejects a wrong code...
    const wrongDoor = codeDoor("1", "door_code2");
    const wrong = tryCode(state, "room1", wrongDoor, "2");
    expect(wrong.kind).toBe("locked");
    if (wrong.kind === "locked") {
      expect(wrong.state.roomStates["room1"].unlockedObjectIds).toEqual([
        "door_item",
        "door_code",
      ]);
    }
    // ...and submitting to an already-unlocked door is a no-op (ids intact).
    const noop = tryCode(state, "room1", codeDoor("1"), "1");
    expect(noop.kind).toBe("no_op");

    // After a JSON round-trip the ids survive (Req 5.8 groundwork).
    const restored: GameState = JSON.parse(JSON.stringify(state));
    expect(isUnlocked(restored, "room1", "door_item")).toBe(true);
    expect(isUnlocked(restored, "room1", "door_code")).toBe(true);
  });

  it("isUnlocked is false for unknown rooms and objects", () => {
    const state = createInitialState(levelWith([]));
    expect(isUnlocked(state, "room1", "door_missing")).toBe(false);
    expect(isUnlocked(state, "roomX", "door_item")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Alcove door walkable after unlock (Requirement 5.7)
// ---------------------------------------------------------------------------

describe("alcove door walkable after unlock (existing movement check)", () => {
  /**
   * Grid (7x7), player starts at (3,3) facing east.  An alcove door with a
   * code lock sits at (4,3); behind it, at (5,3), a note waits inside the
   * alcove.  The door has NO targetRoom, so unlocking it makes the tile
   * walkable through the existing movement.ts solidity check.
   */
  const alcoveDoor: DoorObject = {
    id: "alcove_door",
    type: "door",
    position: { col: 4, row: 3 },
    lock: {
      type: "code",
      correctCode: "13",
      lockedMessage: "The alcove is sealed.",
      wrongMessage: "Nothing happens.",
      answerSourceIds: [],
    },
  };
  const alcoveNote: LevelObject = {
    id: "alcove_note",
    type: "note",
    position: { col: 5, row: 3 },
    variants: [{ text: "A dusty note." }],
  };

  it("blocks movement while locked, even facing the door", () => {
    const level = levelWith([alcoveDoor, alcoveNote]);
    const state = createInitialState(level);
    state.player.facing = "east";

    const move = applyMove(level, state, "east");
    expect(move.type).toBe("blocked");
  });

  it("becomes walkable after unlock: the player walks THROUGH into the alcove (Req 5.7)", () => {
    const level = levelWith([alcoveDoor, alcoveNote]);
    let state = createInitialState(level);

    const result = tryCode(state, "room1", alcoveDoor, "13");
    expect(result.kind).toBe("unlocked");
    if (result.kind !== "unlocked") throw new Error("expected unlock");
    state = result.state;

    // Step 1: onto the (no longer solid) door tile.
    const step1 = applyMove(level, state, "east");
    expect(step1.type).toBe("moved");
    if (step1.type === "moved") {
      expect(step1.to).toEqual({ col: 4, row: 3 });
    }

    // Step 2: past the door, into the alcove (the note at (5,3) is solid).
    const step2 = applyMove(level, step1.state, "east");
    expect(step2.type).toBe("blocked"); // note is solid
    const step2b = applyMove(level, step1.state, "south");
    expect(step2b.type).toBe("moved");
  });

  it("an unlocked EXIT door transitions rooms through the existing check", () => {
    // The code door above has targetRoom "room1" itself; use a real second room.
    const level: Level = {
      startRoom: "room1",
      startPosition: { col: 3, row: 3 },
      rooms: [
        makeRoom({
          id: "room1",
          objects: [codeDoor("13", "door_code", "room2")],
          entryPoints: [],
        }),
        makeRoom({
          id: "room2",
          objects: [],
          entryPoints: [{ name: "entry", position: { col: 1, row: 1 } }],
        }),
      ],
    };
    const door = level.rooms[0].objects[0] as DoorObject;
    let state = createInitialState(level);

    const result = tryCode(state, "room1", door, "13");
    if (result.kind !== "unlocked") throw new Error("expected unlock");
    state = result.state;

    const move = applyMove(level, state, "east");
    expect(move.type).toBe("transitioned");
    if (move.type === "transitioned") {
      expect(state.currentRoomId === "room1").toBe(true);
      expect(move.state.currentRoomId).toBe("room2");
    }
  });
});

// ---------------------------------------------------------------------------
// No-op guarantees for submit_code / submit_answer (function level)
// ---------------------------------------------------------------------------

describe("submit no-ops", () => {
  it("tryCode / tryAnswer never change state on no-op doors", () => {
    const door = codeDoor("1");
    const question = questionDoor(0);
    const level = levelWith([door]);
    const state = createInitialState(level);
    // Unlock BOTH the code door (by id) and the question door (by id).
    const unlockedState = unlock(
      unlock(state, "room1", "door_code"),
      "room1",
      "door_q"
    );

    const before = JSON.stringify(unlockedState);
    const code = tryCode(unlockedState, "room1", door, "wrong");
    const answer = tryAnswer(unlockedState, "room1", question, 2);

    expect(code.kind).toBe("no_op");
    expect(answer.kind).toBe("no_op");
    // No-op results carry no state at all.
    expect("state" in code).toBe(false);
    expect("state" in answer).toBe(false);
    expect(before).toBe(JSON.stringify(unlockedState));
  });
});
