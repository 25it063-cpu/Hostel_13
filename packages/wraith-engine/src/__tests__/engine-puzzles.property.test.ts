/**
 * Property-based tests for the engine-puzzles stage (task 3).
 *
 * Both properties drive the engine via dispatch() with real actions on
 * generated valid levels containing locks and items.
 *
 *  Feature: engine-puzzles, Property 1: unlocked locks stay unlocked
 *  Validates: Requirements 5.4, 5.6
 *
 *  Feature: engine-puzzles, Property 2: inventory never negative or duplicated
 *  Validates: Requirements 4.1, 4.3, 4.4
 */

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { createEngineWorld } from "../engine.js";
import { Level, Room, LevelObject, InputAction, GameState } from "../types.js";

// ---------------------------------------------------------------------------
// Generated level
// ---------------------------------------------------------------------------

const ROOM_ID = "room_1";
const CORRECT_CODE = "99999"; // every generated wrong code differs from this
const WRONG_CODES = ["0", "1", "1234", "42", "0000", "88888", "12"];
const WRONG_ANSWER_INDICES: Array<0 | 1 | 2 | 3> = [1, 2, 3]; // correctIndex is 0

/** All item ids the generator can place; itm_0 is required by door_item. */
const ITEM_TILES = [
  { col: 4, row: 5 },
  { col: 5, row: 5 },
  { col: 3, row: 5 },
];

/**
 * One 9x9 room.  Player starts at (4,4) facing south.
 *
 *   - door_item  at (3,4)  west:  item lock on "itm_0", not consumed
 *   - door_code  at (5,4)  east:  code lock (correct 99999)
 *   - door_quiz  at (4,3)  north: question lock (correct index 0)
 *   - 1..3 items along row 5, always including itm_0 at (4,5)
 */
function buildLevel(numItems: number): Level {
  const objects: LevelObject[] = [
    {
      id: "hint_note",
      type: "note",
      position: { col: 7, row: 7 },
      variants: [{ text: "The code is 99999. The answer is one." }],
    },
    {
      id: "door_item",
      type: "door",
      position: { col: 3, row: 4 },
      lock: {
        type: "item",
        requiredItemId: "itm_0",
        consumed: false,
        lockedMessage: "It needs itm_0.",
      },
    },
    {
      id: "door_code",
      type: "door",
      position: { col: 5, row: 4 },
      lock: {
        type: "code",
        correctCode: CORRECT_CODE,
        lockedMessage: "Enter the code.",
        wrongMessage: "Wrong code.",
        answerSourceIds: ["hint_note"],
      },
    },
    {
      id: "door_quiz",
      type: "door",
      position: { col: 4, row: 3 },
      lock: {
        type: "question",
        prompt: "Pick option 1.",
        options: ["one", "two", "three", "four"] as [string, string, string, string],
        correctIndex: 0,
        hint: "It is the first one.",
        lockedMessage: "Answer the question.",
        wrongMessage: "Nope.",
        answerSourceIds: ["hint_note"],
      },
    },
  ];

  for (let i = 0; i < numItems; i++) {
    objects.push({
      id: `itm_${i}`,
      type: "item",
      position: { col: ITEM_TILES[i].col, row: ITEM_TILES[i].row },
      name: `Item ${i}`,
      description: `Test item ${i}.`,
    });
  }

  const room: Room = {
    id: ROOM_ID,
    width: 9,
    height: 9,
    walls: [],
    entryPoints: [],
    objects,
  };

  return {
    startRoom: ROOM_ID,
    startPosition: { col: 4, row: 4 },
    rooms: [room],
  };
}

/** Union of all unlocked object ids across every room state. */
function unlockedSet(state: GameState): Set<string> {
  const set = new Set<string>();
  for (const roomState of Object.values(state.roomStates)) {
    for (const id of roomState.unlockedObjectIds) set.add(id);
  }
  return set;
}

/** Random gameplay action: interact, move, a guaranteed-wrong code,
 *  or a guaranteed-wrong answer (Property 1 action space). */
const actionArb: fc.Arbitrary<InputAction> = fc.oneof(
  fc.constant({ type: "interact" } as const),
  fc.constant({ type: "advance_dialog" } as const),
  fc.constantFrom("north", "south", "east", "west").map(
    (direction) => ({ type: "move", direction } as const)
  ),
  fc.constantFrom(...WRONG_CODES).map((code) => ({
    type: "submit_code",
    objectId: "door_code",
    code,
  } as const)),
  fc.constantFrom(...WRONG_ANSWER_INDICES).map((index) => ({
    type: "submit_answer",
    objectId: "door_quiz",
    index,
  } as const))
);

const numItemsArb = fc.integer({ min: 1, max: 3 });
const actionsArb = fc.array(actionArb, { minLength: 0, maxLength: 40 });

/** Deterministic prefix that guarantees at least one unlock exists:
 *  pick up itm_0 (facing south), face the item door west, unlock it. */
const UNLOCK_PREFIX: InputAction[] = [
  { type: "interact" },                    // picks up itm_0 at (4,5)
  { type: "move", direction: "west" },     // blocked by locked door_item, faces west
  { type: "interact" },                    // item lock opens → door_item unlocked
];

// ---------------------------------------------------------------------------
// Property 1: unlocked locks stay unlocked
// Feature: engine-puzzles, Property 1: unlocked locks stay unlocked
// Validates: Requirements 5.4, 5.6
// ---------------------------------------------------------------------------

describe("Property 1: unlocked locks stay unlocked", () => {
  it("unlockedObjectIds never shrinks and wrong submissions never add ids", () => {
    const property = fc.property(numItemsArb, actionsArb, (numItems, actions) => {
      const engine = createEngineWorld(buildLevel(numItems));

      for (const action of UNLOCK_PREFIX) engine.dispatch(action);

      // The prefix must have unlocked the item door deterministically.
      let previous = unlockedSet(engine.state);
      if (!previous.has("door_item")) return false;

      // Run the random tail.
      for (const action of actions) {
        engine.dispatch(action);
        const now = unlockedSet(engine.state);
        for (const id of previous) {
          if (!now.has(id)) return false;
        }

        // No wrong code / wrong answer ever adds an id.
        if (action.type === "submit_code" || action.type === "submit_answer") {
          if (now.size !== previous.size) return false;
        }

        previous = now;
      }
      return true;
    });

    fc.assert(property, { numRuns: 100 });
  });
});

// ---------------------------------------------------------------------------
// Property 2: inventory never negative or duplicated
// Feature: engine-puzzles, Property 2: inventory never negative or duplicated
// Validates: Requirements 4.1, 4.3, 4.4
// ---------------------------------------------------------------------------

describe("Property 2: inventory never negative or duplicated", () => {
  it("inventory holds no duplicates and picked items are removed from their room", () => {
    const property = fc.property(numItemsArb, actionsArb, (numItems, actions) => {
      const engine = createEngineWorld(buildLevel(numItems));

      /** Check the invariants on the current state. */
      const invariantsHold = (state: GameState): boolean => {
        if (state.inventory.length < 0) return false;

        // No duplicate ids.
        if (new Set(state.inventory).size !== state.inventory.length) return false;

        // An item in inventory must be removed from its room (all items
        // live in the single generated room).
        const removed = new Set(
          state.roomStates[ROOM_ID]?.removedObjectIds ?? []
        );
        for (const itemId of state.inventory) {
          if (!removed.has(itemId)) return false;
        }
        return true;
      };

      for (const action of [...UNLOCK_PREFIX, ...actions]) {
        engine.dispatch(action);
        if (!invariantsHold(engine.state)) return false;
      }
      return true;
    });

    fc.assert(property, { numRuns: 100 });
  });
});
