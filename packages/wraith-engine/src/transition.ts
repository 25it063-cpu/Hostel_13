// Wraith Engine — RoomTransition
// applyRoomTransition atomically resolves an exit target room + entry point,
// sets currentRoomId, places the player on the entry-point tile, and records
// the target room as visited.

import {
  Level,
  GameState,
  DoorObject,
} from "./types.js";
import { ensureRoomState } from "./state.js";
import { selectVariant, applySetFlags } from "./variants.js";

// ---------------------------------------------------------------------------
// TransitionResult — returned to callers so Task 6 can emit events
// ---------------------------------------------------------------------------

export type TransitionResult = {
  state: GameState;
  /** Name of the entry point where the player landed. */
  entryPointName: string;
  /** Whether this was the first visit to the target room. */
  firstVisit: boolean;
  /** Entry text lines of the target room; set on first visit only. */
  entryLines?: string[];
  /** Flags set by the chosen entry text variant (already applied to state). */
  entrySetFlags?: string[];
};

// ---------------------------------------------------------------------------
// applyRoomTransition
// ---------------------------------------------------------------------------

/**
 * Performs an atomic room transition.
 *
 * Given the exit object the player just stepped onto, this function:
 *  1. Resolves the target room from the level.
 *  2. Resolves the named entry point in the target room.
 *  3. Clones the state and sets currentRoomId, player.position.
 *  4. Adds the target room to visitedRooms if not already present.
 *  5. Ensures a RoomState entry exists for the target room.
 *
 * Returns a TransitionResult so the calling engine can emit room_changed.
 *
 * Throws if the exit target room or entry point cannot be resolved (this
 * should not happen in a validated level, but we guard defensively).
 */
export function applyRoomTransition(
  level: Level,
  state: GameState,
  exit: DoorObject
): TransitionResult {
  if (!exit.targetRoom || !exit.targetEntryPoint) {
    throw new Error(
      `applyRoomTransition: exit "${exit.id}" has no targetRoom/targetEntryPoint`
    );
  }

  // Win exit: the game ends here; no room change (engine emits win_screen).
  if (exit.winExit) {
    return {
      state,
      entryPointName: "",
      firstVisit: false,
    };
  }

  const targetRoom = level.rooms.find((r) => r.id === exit.targetRoom);
  if (!targetRoom) {
    throw new Error(
      `applyRoomTransition: exit "${exit.id}" targets unknown room "${exit.targetRoom}"`
    );
  }

  const entryPoint = targetRoom.entryPoints.find(
    (ep) => ep.name === exit.targetEntryPoint
  );
  if (!entryPoint) {
    throw new Error(
      `applyRoomTransition: exit "${exit.id}" targets unknown entry point "${exit.targetEntryPoint}" in room "${exit.targetRoom}"`
    );
  }

  // --- Atomic state update ---
  // Deep-clone the top-level mutable references to avoid partial mutation on
  // any potential future throw.
  const firstVisit = !state.visitedRooms.includes(exit.targetRoom);

  const nextState: GameState = {
    ...state,
    currentRoomId: exit.targetRoom,
    player: {
      ...state.player,
      position: { col: entryPoint.position.col, row: entryPoint.position.row },
    },
    visitedRooms: firstVisit
      ? [...state.visitedRooms, exit.targetRoom]
      : [...state.visitedRooms],
    roomStates: { ...state.roomStates },
  };

  // Ensure a RoomState entry for the target room (lazy creation).
  ensureRoomState(nextState, exit.targetRoom);

  // Entry text: first visit only (visitedRooms), variant chosen once.
  let entryLines: string[] | undefined;
  let entrySetFlags: string[] | undefined;
  if (firstVisit && targetRoom.entryText) {
    nextState.flags = [...nextState.flags];
    const variant = selectVariant(targetRoom.entryText, nextState);
    if (variant) {
      const text = variant.text as string | string[];
      entryLines = Array.isArray(text) ? [...text] : [text];
      entrySetFlags = [...(variant.setFlags ?? [])];
      applySetFlags(variant, nextState);
    }
  }

  return {
    state: nextState,
    entryPointName: entryPoint.name,
    firstVisit,
    entryLines,
    entrySetFlags,
  };
}
