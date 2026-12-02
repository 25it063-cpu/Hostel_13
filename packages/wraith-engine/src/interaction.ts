// Wraith Engine — Interaction
// getFacingTarget finds the object on the adjacent tile in player.facing;
// interact dispatches by object type.  No target → no event, no state
// change (Requirement 3.2).  Pure: returns a new state and a result
// description; event emission is wired into engine dispatch in task 3.
//
// This module is the dispatch SKELETON: item handling (pickup) is complete;
// lock, dialogue and terminal behaviour is filled in by tasks 2–4.

import {
  Level,
  GameState,
  Tile,
  Direction,
  LevelObject,
  ItemObject,
  DoorObject,
  NoteObject,
  TerminalObject,
  GhostObject,
  TextVariant,
} from "./types.js";
import { pickup } from "./inventory.js";
import { selectVariant, applySetFlags } from "./variants.js";

// ---------------------------------------------------------------------------
// Direction deltas (same mapping as movement.ts)
// ---------------------------------------------------------------------------

const DIRECTION_DELTA: Record<Direction, { dc: number; dr: number }> = {
  north: { dc: 0, dr: -1 },
  south: { dc: 0, dr: 1 },
  east: { dc: 1, dr: 0 },
  west: { dc: -1, dr: 0 },
};

// ---------------------------------------------------------------------------
// Dialog session (non-serialised, held by the engine outside GameState)
// ---------------------------------------------------------------------------

/**
 * Per-play session data that is NOT part of GameState (never serialised).
 * Tracks which multi-line dialogue is open and the current line index.
 * The engine resets it on restart() and restore().
 */
export type InteractionSession = {
  /** Currently open dialogue, if any. */
  dialog?: {
    objectId: string;
    lineIndex: number;
    /** Lines of the variant chosen when the conversation started. */
    lines: string[];
    /** Flags of the chosen variant (already applied at selection). */
    setFlags: string[];
  };
  /** The locked door (keypad or quiz) the player is currently answering. */
  activeLock?: {
    objectId: string;
    kind: "code" | "question";
  };
}

/** A freshly reset session. */
export function createSession(): InteractionSession {
  return {};
}

/**
 * Select a variant once, store its lines and setFlags in session.dialog and
 * apply setFlags.  Returns the new state.  An empty variant list yields no
 * lines and never throws.
 */
function startConversation(
  objectId: string,
  variants: TextVariant[],
  state: GameState,
  session: InteractionSession
): GameState {
  const next: GameState = { ...state, flags: [...state.flags] };
  const variant = selectVariant(variants, next);
  const text = variant?.text ?? [];
  session.dialog = {
    objectId,
    lineIndex: -1, // no line shown yet
    lines: Array.isArray(text) ? [...text] : [text],
    setFlags: [...(variant?.setFlags ?? [])],
  };
  if (variant) applySetFlags(variant, next);
  return next;
}

// ---------------------------------------------------------------------------
// getFacingTarget
// ---------------------------------------------------------------------------

/**
 * Returns the object on the tile adjacent to the player in player.facing,
 * or null when the tile is empty / out of bounds / holds a removed object.
 */
export function getFacingTarget(
  level: Level,
  state: GameState
): LevelObject | null {
  const room = level.rooms.find((r) => r.id === state.currentRoomId);
  if (!room) return null;

  const { dc, dr } = DIRECTION_DELTA[state.player.facing];
  const target: Tile = {
    col: state.player.position.col + dc,
    row: state.player.position.row + dr,
  };

  if (target.col < 0 || target.col >= room.width) return null;
  if (target.row < 0 || target.row >= room.height) return null;

  const roomState = state.roomStates[state.currentRoomId];
  const removed = roomState ? roomState.removedObjectIds : [];

  const obj = room.objects.find(
    (o) =>
      o.position.col === target.col &&
      o.position.row === target.row &&
      !removed.includes(o.id)
  );
  return obj ?? null;
}

// ---------------------------------------------------------------------------
// interact — dispatch by object type
// ---------------------------------------------------------------------------

/**
 * Result of one interaction.  The engine (task 3) turns these into
 * WraithEvents.  `state` is the (possibly new) game state; `events` lists
 * the logical outcomes for the engine to emit.
 */
export type InteractionOutcome =
  | { kind: "none" }
  | { kind: "item_picked_up"; itemId: string; name: string }
  | { kind: "item_already_gone"; itemId: string }
  | { kind: "door"; door: DoorObject }
  | { kind: "note"; note: NoteObject }
  | { kind: "terminal"; terminal: TerminalObject }
  | { kind: "ghost"; ghost: GhostObject };

export type InteractionResult = {
  state: GameState;
  session: InteractionSession;
  outcome: InteractionOutcome;
};

/**
 * Interact with the object on the adjacent faced tile (Requirement 3.1).
 * When nothing interactable is in front of the player, returns the state
 * and session unchanged with outcome "none" — no event, no state change
 * (Requirement 3.2).
 */
export function interact(
  level: Level,
  state: GameState,
  session: InteractionSession
): InteractionResult {
  const target = getFacingTarget(level, state);
  if (!target) {
    return { state, session, outcome: { kind: "none" } };
  }

  switch (target.type) {
    case "item": {
      const item = target as ItemObject;
      // Re-interacting with a picked-up item is impossible: once removed,
      // getFacingTarget no longer returns it.  Belt-and-braces guard below.
      if (state.inventory.includes(item.id)) {
        return {
          state,
          session,
          outcome: { kind: "item_already_gone", itemId: item.id },
        };
      }
      const nextState = pickup(state, state.currentRoomId, item.id);
      return {
        state: nextState,
        session,
        outcome: { kind: "item_picked_up", itemId: item.id, name: item.name },
      };
    }

    case "door": {
      // Lock resolution, exits and alcove doors are implemented in tasks 2–3.
      return { state, session, outcome: { kind: "door", door: target as DoorObject } };
    }

    case "note": {
      const next = startConversation(target.id, target.variants, state, session);
      return { state: next, session, outcome: { kind: "note", note: target as NoteObject } };
    }

    case "terminal": {
      const next = startConversation(target.id, target.variants, state, session);
      return { state: next, session, outcome: { kind: "terminal", terminal: target as TerminalObject } };
    }

    case "ghost": {
      // An open conversation with this ghost continues with its stored lines.
      const open = session.dialog?.objectId === target.id;
      const next = open
        ? state
        : startConversation(target.id, target.variants, state, session);
      return { state: next, session, outcome: { kind: "ghost", ghost: target as GhostObject } };
    }

    default: {
      return { state, session, outcome: { kind: "none" } };
    }
  }
}
