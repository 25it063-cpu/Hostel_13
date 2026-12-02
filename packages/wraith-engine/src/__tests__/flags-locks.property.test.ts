/**
 * Feature: engine-story, Property 1: Flags never change lock outcomes
 *
 * For any flag set F and lock L, whether L opens is identical with or without F.
 *
 * **Validates: Requirements 10.6**
 */

import { describe, it } from "vitest";
import * as fc from "fast-check";
import { checkItemLock, tryAnswer, tryCode, LockCheckResult } from "../locks.js";
import { DoorObject, GameState, Lock } from "../types.js";

const lockArb: fc.Arbitrary<Lock> = fc.oneof(
  fc.record({
    type: fc.constant("item" as const),
    requiredItemId: fc.constantFrom("a", "b", "c"),
    consumed: fc.boolean(),
    lockedMessage: fc.constant("locked"),
  }),
  fc.record({
    type: fc.constant("code" as const),
    correctCode: fc.stringMatching(/^[0-9]{1,6}$/),
    lockedMessage: fc.constant("locked"),
    wrongMessage: fc.constant("wrong"),
    answerSourceIds: fc.constant([] as string[]),
  }),
  fc.record({
    type: fc.constant("question" as const),
    prompt: fc.constant("q"),
    options: fc.constant(["a", "b", "c", "d"] as [string, string, string, string]),
    correctIndex: fc.constantFrom(0, 1, 2, 3) as fc.Arbitrary<0 | 1 | 2 | 3>,
    hint: fc.constant("hint"),
    lockedMessage: fc.constant("locked"),
    wrongMessage: fc.constant("wrong"),
    answerSourceIds: fc.constant([] as string[]),
  })
);

function attempt(
  state: GameState,
  door: DoorObject,
  code: string,
  index: number
): LockCheckResult {
  switch (door.lock?.type) {
    case "item":
      return checkItemLock(state, "r1", door);
    case "code":
      return tryCode(state, "r1", door, code);
    default:
      return tryAnswer(state, "r1", door, index);
  }
}

describe("Feature: engine-story, Property 1: Flags never change lock outcomes", () => {
  it("lock outcome is identical with or without any flag set", () => {
    fc.assert(
      fc.property(
        lockArb,
        fc.uniqueArray(fc.constantFrom("a", "b", "c"), { maxLength: 3 }),
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), { maxLength: 8 }),
        fc.stringMatching(/^[0-9]{0,6}$/),
        fc.integer({ min: 0, max: 3 }),
        (lock, inventory, flags, code, index) => {
          const door: DoorObject = {
            id: "door1",
            type: "door",
            position: { col: 1, row: 1 },
            lock,
          };
          const base: GameState = {
            currentRoomId: "r1",
            player: { position: { col: 0, row: 0 }, facing: "south" },
            moveCounter: 0,
            visitedRooms: ["r1"],
            roomStates: {
              r1: { removedObjectIds: [], unlockedObjectIds: [] },
            },
            inventory,
            flags: [],
          };
          const withFlags: GameState = { ...base, flags };

          const without = attempt(base, door, code, index);
          const with_ = attempt(withFlags, door, code, index);

          if (without.kind !== with_.kind) return false;
          if (without.kind === "no_op" || with_.kind === "no_op") return true;
          return (
            JSON.stringify({ ...without, state: { ...without.state, flags: [] } }) ===
            JSON.stringify({ ...with_, state: { ...with_.state, flags: [] } })
          );
        }
      ),
      { numRuns: 100 }
    );
  });
});
