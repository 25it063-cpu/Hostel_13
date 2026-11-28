// Wraith Engine — StateManager
// createInitialState() builds the starting GameState from a loaded Level.
// RoomState entries are created lazily (on first visit).
// GameState is exposed as Readonly<GameState> to prevent external mutation.

import { Level, GameState, RoomState } from "./types.js";

// ---------------------------------------------------------------------------
// createInitialState
// ---------------------------------------------------------------------------

/**
 * Build the starting GameState from a validated Level.
 * The start room is added to visitedRooms and gets an empty RoomState.
 * All other fields begin at zero / empty.
 */
export function createInitialState(level: Level): GameState {
  const startRoomState: RoomState = {
    removedObjectIds: [],
    unlockedObjectIds: [],
  };

  return {
    currentRoomId: level.startRoom,
    player: {
      position: { col: level.startPosition.col, row: level.startPosition.row },
      facing: "south",
    },
    moveCounter: 0,
    visitedRooms: [level.startRoom],
    roomStates: {
      [level.startRoom]: startRoomState,
    },
    inventory: [],
    flags: [],
  };
}

// ---------------------------------------------------------------------------
// ensureRoomState — lazy RoomState creation helper
// ---------------------------------------------------------------------------

/**
 * Returns the existing RoomState for roomId, or inserts and returns a new
 * empty one.  Mutates `state.roomStates` in place (call only from engine
 * mutation functions).
 */
export function ensureRoomState(state: GameState, roomId: string): RoomState {
  if (!state.roomStates[roomId]) {
    state.roomStates[roomId] = {
      removedObjectIds: [],
      unlockedObjectIds: [],
    };
  }
  return state.roomStates[roomId];
}
