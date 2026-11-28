// Wraith Engine — Movement
// applyMove enforces movement rules: grid bounds, walls, door solidity,
// move counter, facing direction updates, and room-transition hand-off.

import {
  Level,
  GameState,
  Direction,
  Tile,
  Room,
  LevelObject,
  DoorObject,
} from "./types.js";
import { applyRoomTransition, TransitionResult } from "./transition.js";

// ---------------------------------------------------------------------------
// MoveResult — returned to callers so Task 6 can emit events
// ---------------------------------------------------------------------------

export type MoveResult =
  | {
      type: "moved";
      state: GameState;
      from: Tile;
      to: Tile;
    }
  | {
      type: "blocked";
      state: GameState;
      attempted: Tile;
    }
  | {
      type: "transitioned";
      state: GameState;
      from: Tile;
      transition: TransitionResult;
    };

// ---------------------------------------------------------------------------
// Direction deltas
// ---------------------------------------------------------------------------

const DIRECTION_DELTA: Record<Direction, { dc: number; dr: number }> = {
  north: { dc: 0, dr: -1 },
  south: { dc: 0, dr: 1 },
  east:  { dc: 1, dr: 0 },
  west:  { dc: -1, dr: 0 },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function inBounds(tile: Tile, room: Room): boolean {
  return (
    tile.col >= 0 &&
    tile.col < room.width &&
    tile.row >= 0 &&
    tile.row < room.height
  );
}

function isWall(tile: Tile, room: Room): boolean {
  return room.walls.some((w) => w.col === tile.col && w.row === tile.row);
}

/**
 * Returns the object at the given tile in the room (if any), skipping objects
 * in removedObjectIds.
 */
function objectAt(
  tile: Tile,
  room: Room,
  removedObjectIds: string[]
): LevelObject | undefined {
  return room.objects.find(
    (obj) =>
      obj.position.col === tile.col &&
      obj.position.row === tile.row &&
      !removedObjectIds.includes(obj.id)
  );
}

/**
 * Returns true if the object blocks movement.
 *
 * Rules:
 *  - A door is solid ONLY when it has a lock AND that lock is not in
 *    unlockedObjectIds.  A door with no lock is always walkable.
 *  - All other object types are always solid.
 */
function isSolid(obj: LevelObject, unlockedObjectIds: string[]): boolean {
  if (obj.type === "door") {
    const door = obj as DoorObject;
    if (!door.lock) return false; // no lock → walkable
    return !unlockedObjectIds.includes(door.id); // locked → solid; unlocked → walkable
  }
  return true; // item, terminal, note, ghost are always solid
}

/**
 * Returns true if the door is an unlocked exit (has targetRoom and is not
 * blocked by a lock).
 */
function isUnlockedExit(obj: LevelObject, unlockedObjectIds: string[]): boolean {
  if (obj.type !== "door") return false;
  const door = obj as DoorObject;
  if (!door.targetRoom) return false; // alcove door, not an exit
  if (!door.lock) return true;        // no lock → always unlocked
  return unlockedObjectIds.includes(door.id); // has lock but unlocked
}

// ---------------------------------------------------------------------------
// applyMove — public entry point
// ---------------------------------------------------------------------------

/**
 * Apply a single move action to the current game state.
 *
 * Rules (from design doc):
 *  1. Compute target tile.
 *  2. If outside grid → blocked.
 *  3. If wall → blocked.
 *  4. If solid object → blocked (locked door blocks; no-lock door is walkable).
 *  5. If unlocked exit → trigger room transition.
 *  6. Otherwise → move, increment counter.
 *  Always update player.facing to direction pressed (blocked or not).
 */
export function applyMove(
  level: Level,
  state: GameState,
  direction: Direction
): MoveResult {
  const currentRoom = level.rooms.find((r) => r.id === state.currentRoomId);
  if (!currentRoom) {
    // Should never happen in a validated level.
    throw new Error(`applyMove: current room "${state.currentRoomId}" not found`);
  }

  const roomState = state.roomStates[state.currentRoomId] ?? {
    removedObjectIds: [],
    unlockedObjectIds: [],
  };

  const { dc, dr } = DIRECTION_DELTA[direction];
  const from: Tile = { col: state.player.position.col, row: state.player.position.row };
  const target: Tile = { col: from.col + dc, row: from.row + dr };

  // Always update facing, regardless of whether the move is blocked.
  const updatedPlayer = { ...state.player, facing: direction };

  // 1. Bounds check
  if (!inBounds(target, currentRoom)) {
    return {
      type: "blocked",
      state: { ...state, player: updatedPlayer },
      attempted: target,
    };
  }

  // 2. Wall check
  if (isWall(target, currentRoom)) {
    return {
      type: "blocked",
      state: { ...state, player: updatedPlayer },
      attempted: target,
    };
  }

  // 3. Object check
  const obj = objectAt(target, currentRoom, roomState.removedObjectIds);
  if (obj !== undefined) {
    if (isSolid(obj, roomState.unlockedObjectIds)) {
      // Blocked by solid object (includes locked doors).
      return {
        type: "blocked",
        state: { ...state, player: updatedPlayer },
        attempted: target,
      };
    }

    // Check if it's an unlocked exit — trigger transition.
    if (isUnlockedExit(obj, roomState.unlockedObjectIds)) {
      // Move the player onto the exit tile first, update facing and counter.
      const movedState: GameState = {
        ...state,
        player: { ...updatedPlayer, position: target },
        moveCounter: state.moveCounter + 1,
      };
      const transitionResult = applyRoomTransition(level, movedState, obj as DoorObject);
      return {
        type: "transitioned",
        state: transitionResult.state,
        from,
        transition: transitionResult,
      };
    }

    // Walkable door (alcove, no lock) — treat as normal move below.
  }

  // 4. Normal move: update position, increment counter.
  const nextState: GameState = {
    ...state,
    player: { ...updatedPlayer, position: target },
    moveCounter: state.moveCounter + 1,
  };

  return {
    type: "moved",
    state: nextState,
    from,
    to: target,
  };
}
