// Wraith Engine — Locks (engine-puzzles task 2)
// Pure lock operations on GameState.  Three lock kinds: item, code and
// question.  Unlock pushes the object id into
// roomStates[roomId].unlockedObjectIds; that list only ever grows, so nothing
// relocks (Requirement 5.6).  Door solidity is NOT checked here — movement.ts
// already treats a door with an unlocked id as walkable (including alcove
// doors without targetRoom), so an unlock is immediately walkable.

import {
  DoorObject,
  GameState,
  ItemLock,
  CodeLock,
  QuestionLock,
  RoomState,
} from "./types.js";
import { hasItem, removeItem } from "./inventory.js";

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

/**
 * Outcome of one lock attempt.  `kind: "no_op"` covers submit_code /
 * submit_answer on an object that is not a locked door of that kind, or is
 * already unlocked — no state change, nothing to emit.
 */
export type LockCheckResult =
  | { kind: "no_op" }
  | {
      /** Requirement not met: lock stays closed, message shown. */
      kind: "locked";
      state: GameState;
      message: string;
      speaker?: string;
      /** Question locks show the hint on a wrong answer (Req 5.4). */
      hint?: string;
    }
  | {
      /** Requirement met: the door is now unlocked. */
      kind: "unlocked";
      state: GameState;
      /** Set when a consumed item lock removed the item from inventory. */
      consumedItemId?: string;
    };

// ---------------------------------------------------------------------------
// isUnlocked / unlock
// ---------------------------------------------------------------------------

/** True when the object id is present in the room's unlockedObjectIds. */
export function isUnlocked(
  state: GameState,
  roomId: string,
  objectId: string
): boolean {
  const roomState = state.roomStates[roomId];
  return roomState ? roomState.unlockedObjectIds.includes(objectId) : false;
}

/**
 * Mark an object unlocked.  Idempotent and monotone: the id is appended at
 * most once and is NEVER removed by any other operation (Requirement 5.6).
 * Returns a new state; never mutates the input.
 */
export function unlock(
  state: GameState,
  roomId: string,
  objectId: string
): GameState {
  if (isUnlocked(state, roomId, objectId)) {
    return state;
  }
  const roomState: RoomState = state.roomStates[roomId] ?? {
    removedObjectIds: [],
    unlockedObjectIds: [],
  };
  return {
    ...state,
    roomStates: {
      ...state.roomStates,
      [roomId]: {
        ...roomState,
        unlockedObjectIds: [...roomState.unlockedObjectIds, objectId],
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Item locks (Requirement 5.1)
// ---------------------------------------------------------------------------

/**
 * Attempt an item lock.  Unlocks when the player carries lock.requiredItemId;
 * when lock.consumed, the item is removed from the inventory.  Missing item →
 * locked result with the lock's lockedMessage / lockedSpeaker (Requirement
 * 5.5).  Already-unlocked doors are a no-op.
 */
export function checkItemLock(
  state: GameState,
  roomId: string,
  door: DoorObject
): LockCheckResult {
  if (door.lock?.type !== "item") return { kind: "no_op" };
  if (isUnlocked(state, roomId, door.id)) return { kind: "no_op" };

  const lock = door.lock as ItemLock;

  if (!hasItem(state, lock.requiredItemId)) {
    return {
      kind: "locked",
      state,
      message: lock.lockedMessage,
      speaker: lock.lockedSpeaker,
    };
  }

  let nextState = unlock(state, roomId, door.id);
  let consumedItemId: string | undefined;

  if (lock.consumed) {
    nextState = removeItem(nextState, lock.requiredItemId);
    consumedItemId = lock.requiredItemId;
  }

  return { kind: "unlocked", state: nextState, consumedItemId };
}

// ---------------------------------------------------------------------------
// Code locks (Requirements 5.2, 5.4)
// ---------------------------------------------------------------------------

/**
 * Attempt a code lock with the entered code string (any length).  Exact
 * string compare.  Wrong → locked result with wrongMessage / wrongSpeaker;
 * the player can retry without limit (no attempt counter exists anywhere).
 * Non-code or already-unlocked doors are a no-op.
 */
export function tryCode(
  state: GameState,
  roomId: string,
  door: DoorObject,
  code: string
): LockCheckResult {
  if (door.lock?.type !== "code") return { kind: "no_op" };
  if (isUnlocked(state, roomId, door.id)) return { kind: "no_op" };

  const lock = door.lock as CodeLock;

  if (code === lock.correctCode) {
    return { kind: "unlocked", state: unlock(state, roomId, door.id) };
  }

  return {
    kind: "locked",
    state,
    message: lock.wrongMessage,
    speaker: lock.wrongSpeaker,
  };
}

// ---------------------------------------------------------------------------
// Question locks (Requirements 5.3, 5.4)
// ---------------------------------------------------------------------------

/**
 * Attempt a question lock by answer index (0–3).  Correct index → unlocked.
 * Wrong → locked result with wrongMessage, wrongSpeaker and the hint
 * (Requirement 5.4).  Non-question or already-unlocked doors are a no-op.
 */
export function tryAnswer(
  state: GameState,
  roomId: string,
  door: DoorObject,
  index: number
): LockCheckResult {
  if (door.lock?.type !== "question") return { kind: "no_op" };
  if (isUnlocked(state, roomId, door.id)) return { kind: "no_op" };

  const lock = door.lock as QuestionLock;

  if (index === lock.correctIndex) {
    return { kind: "unlocked", state: unlock(state, roomId, door.id) };
  }

  return {
    kind: "locked",
    state,
    message: lock.wrongMessage,
    speaker: lock.wrongSpeaker,
    hint: lock.hint,
  };
}
