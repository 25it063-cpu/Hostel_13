// Wraith Engine — EngineWorld
// createEngineWorld gates on validator errors, then wires state, movement,
// transition, events and input into the EngineWorld interface.
//
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.3, 6.4

import {
  Level,
  GameState,
  SerializedState,
  InputAction,
  WraithEvent,
  EngineWorld,
  StateError,
  DoorObject,
  NoteObject,
  TerminalObject,
  GhostObject,
} from "./types.js";
import { validateLevel } from "./validator.js";
import { createInitialState } from "./state.js";
import { applyMove } from "./movement.js";
import { EventBus } from "./events.js";
import { LoadError } from "./types.js";
import {
  interact,
  createSession,
  InteractionSession,
} from "./interaction.js";
import { checkItemLock, tryCode, tryAnswer, isUnlocked } from "./locks.js";

// ---------------------------------------------------------------------------
// createEngineWorld
// ---------------------------------------------------------------------------

/**
 * Create an EngineWorld instance from a validated level.
 *
 * Throws LoadError if the level has structural errors (Requirement 2.6).
 */
export function createEngineWorld(level: Level): EngineWorld {
  // --- Gate on validator errors ---
  const findings = validateLevel(level);
  const errors = findings.filter((f) => f.severity === "error");
  if (errors.length > 0) {
    throw new LoadError(
      `Level has ${errors.length} structural error(s): ${errors.map((e) => e.message).join("; ")}`
    );
  }

  // --- Internal mutable state ---
  const bus = new EventBus();
  const initialState = createInitialState(level);

  // We hold state as a plain mutable variable; callers only see Readonly<GameState>.
  let current: GameState = initialState;

  // Non-serialised interaction session (dialog line index, active keypad /
  // quiz target).  NEVER part of GameState; reset by restart() and restore().
  let session: InteractionSession = createSession();

  // Deep-clone the initial state so restart() can rebuild correctly
  // regardless of any lazy mutations (ensureRoomState, etc.) applied later.
  const frozenInitial: GameState = deepClone(initialState);

  // ---------------------------------------------------------------------------
  // dispatch
  // ---------------------------------------------------------------------------

  function dispatch(action: InputAction): void {
    switch (action.type) {
      case "move": {
        const result = applyMove(level, current, action.direction);
        current = result.state;

        if (result.type === "moved") {
          bus.emit({ type: "move_completed", from: result.from, to: result.to });
        } else if (result.type === "blocked") {
          bus.emit({
            type: "move_blocked",
            attempted: result.attempted,
            facing: current.player.facing,
          });
        } else if (result.type === "transitioned") {
          // Emit move_completed for the step that triggered the transition
          bus.emit({
            type: "move_completed",
            from: result.from,
            to: result.transition.state.player.position,
          });
          bus.emit({
            type: "room_changed",
            roomId: current.currentRoomId,
            entryPoint: result.transition.entryPointName,
            firstVisit: result.transition.firstVisit,
          });
        }
        break;
      }

      case "interact":
      case "advance_dialog": {
        // advance_dialog is an alias for interact (design: reuse E to advance).
        handleInteract();
        break;
      }

      case "open_inventory": {
        bus.emit({ type: "inventory_opened" });
        break;
      }

      case "submit_code": {
        handleSubmitCode(action.objectId, action.code);
        break;
      }

      case "submit_answer": {
        handleSubmitAnswer(action.objectId, action.index);
        break;
      }

      case "restart": {
        restart();
        break;
      }

      default:
        // Unknown action type — ignore without mutating state (Requirement 6.3).
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Interaction wiring (engine-puzzles task 3)
  // ---------------------------------------------------------------------------

  /** Locate a door anywhere in the level by its (level-wide unique) id. */
  function findDoor(objectId: string): { door: DoorObject; roomId: string } | null {
    for (const room of level.rooms) {
      const door = room.objects.find(
        (o) => o.id === objectId && o.type === "door"
      );
      if (door) return { door: door as DoorObject, roomId: room.id };
    }
    return null;
  }

  /** Emit the unlock events for a door: door_unlocked, plus
   *  alcove_opened when the door opens an alcove (no targetRoom). */
  function emitUnlocked(door: DoorObject): void {
    bus.emit({ type: "door_unlocked", objectId: door.id });
    if (!door.targetRoom) {
      bus.emit({ type: "alcove_opened", objectId: door.id });
    }
  }

  /** Turn a LockCheckResult into state + events. */
  function applyLockResult(
    result: ReturnType<typeof checkItemLock>,
    door: DoorObject
  ): void {
    if (result.kind === "locked") {
      bus.emit({
        type: "lock_result",
        objectId: door.id,
        unlocked: false,
        message: result.message,
        speaker: result.speaker,
        hint: result.hint,
      });
    } else if (result.kind === "unlocked") {
      current = result.state;
      session.activeLock = undefined;
      bus.emit({
        type: "lock_result",
        objectId: door.id,
        unlocked: true,
        message: "",
      });
      if (result.consumedItemId) {
        bus.emit({ type: "item_consumed", itemId: result.consumedItemId });
      }
      emitUnlocked(door);
    }
  }

  /** Interact with the faced object: dispatch by object type. */
  function handleInteract(): void {
    const result = interact(level, current, session);
    current = result.state;

    switch (result.outcome.kind) {
      case "item_picked_up": {
        // Any open dialogue is replaced by the pickup; a keypad/quiz
        // prompt (if any) is no longer the focus.
        session.dialog = undefined;
        session.activeLock = undefined;
        bus.emit({
          type: "item_picked_up",
          itemId: result.outcome.itemId,
          name: result.outcome.name,
        });
        break;
      }

      case "door": {
        handleDoor(result.outcome.door);
        break;
      }

      case "note": {
        handleReadable(result.outcome.note);
        break;
      }

      case "terminal": {
        handleReadable(result.outcome.terminal);
        break;
      }

      case "ghost": {
        handleGhost(result.outcome.ghost);
        break;
      }

      default:
        // none / item_already_gone — no event, no state change.
        break;
    }
  }

  /** A door: unlocked or lock-less doors are handled by movement; locked
   *  doors route by lock type (design, interaction rules 3). */
  function handleDoor(door: DoorObject): void {
    const roomId = current.currentRoomId;
    if (!door.lock || isUnlocked(current, roomId, door.id)) {
      session.activeLock = undefined;
      return;
    }

    session.dialog = undefined;

    switch (door.lock.type) {
      case "item": {
        applyLockResult(checkItemLock(current, roomId, door), door);
        break;
      }

      case "code": {
        session.activeLock = { objectId: door.id, kind: "code" };
        bus.emit({
          type: "lock_prompt",
          objectId: door.id,
          kind: "code",
          message: door.lock.lockedMessage,
          speaker: door.lock.lockedSpeaker,
        });
        break;
      }

      case "question": {
        session.activeLock = { objectId: door.id, kind: "question" };
        bus.emit({
          type: "lock_prompt",
          objectId: door.id,
          kind: "question",
          prompt: door.lock.prompt,
          options: door.lock.options,
          message: door.lock.lockedMessage,
          speaker: door.lock.lockedSpeaker,
        });
        break;
      }
    }
  }

  /** Notes and terminals: always the LAST (default, condition-less)
   *  variant; never removed, readable repeatedly (Requirement 3.5). */
  function handleReadable(obj: NoteObject | TerminalObject): void {
    session.dialog = undefined;
    session.activeLock = undefined;
    const variant = obj.variants[obj.variants.length - 1];
    const text = Array.isArray(variant.text)
      ? variant.text.join("\n")
      : variant.text;
    bus.emit({ type: "dialog_text", objectId: obj.id, text });
  }

  /** Ghosts: multi-line dialogue from the LAST (default) variant; each
   *  subsequent interact advances one line (dialog_text followed by
   *  dialog_advanced); the press past the last line CLOSES the dialogue
   *  by emitting dialog_advanced with lineIndex = lineCount (Requirement
   *  3.6).  Ghosts are solid, stationary and never change state
   *  (Requirement 3.8); dialogue state is per ghost object so the same
   *  characterId in another room has its own variants and progress
   *  (Requirement 3.7). */
  function handleGhost(ghost: GhostObject): void {
    const variant = ghost.variants[ghost.variants.length - 1];
    const lines = Array.isArray(variant.text) ? variant.text : [variant.text];

    session.activeLock = undefined;

    const open =
      session.dialog !== undefined && session.dialog.objectId === ghost.id;
    const nextIndex = open ? session.dialog!.lineIndex + 1 : 0;

    if (nextIndex >= lines.length) {
      // Press past the last line: close the dialogue.  The closing
      // dialog_advanced carries lineIndex = lineCount so the app can
      // distinguish "closed" from any valid line index.
      session.dialog = undefined;
      bus.emit({
        type: "dialog_advanced",
        objectId: ghost.id,
        lineIndex: lines.length,
      });
      return;
    }

    session.dialog = { objectId: ghost.id, lineIndex: nextIndex };

    bus.emit({
      type: "dialog_text",
      objectId: ghost.id,
      speaker: ghost.characterId,
      text: lines[nextIndex],
      lineIndex: nextIndex,
      lineCount: lines.length,
    });
    if (open) {
      bus.emit({
        type: "dialog_advanced",
        objectId: ghost.id,
        lineIndex: nextIndex,
      });
    }
  }

  /** submit_code: only acts on the active locked code target. */
  function handleSubmitCode(objectId: string, code: string): void {
    const target = findDoor(objectId);
    if (!target) return;
    if (session.activeLock?.objectId !== objectId) return;
    if (session.activeLock.kind !== "code") return;
    if (target.door.lock?.type !== "code") return;
    if (isUnlocked(current, target.roomId, objectId)) return;

    applyLockResult(tryCode(current, target.roomId, target.door, code), target.door);
  }

  /** submit_answer: only acts on the active locked question target. */
  function handleSubmitAnswer(objectId: string, index: 0 | 1 | 2 | 3): void {
    const target = findDoor(objectId);
    if (!target) return;
    if (session.activeLock?.objectId !== objectId) return;
    if (session.activeLock.kind !== "question") return;
    if (target.door.lock?.type !== "question") return;
    if (isUnlocked(current, target.roomId, objectId)) return;

    applyLockResult(
      tryAnswer(current, target.roomId, target.door, index),
      target.door
    );
  }

  // ---------------------------------------------------------------------------
  // on
  // ---------------------------------------------------------------------------

  function on(listener: (event: WraithEvent) => void): () => void {
    return bus.subscribe(listener);
  }

  // ---------------------------------------------------------------------------
  // save / restore
  // ---------------------------------------------------------------------------

  function save(): SerializedState {
    return deepClone(current);
  }

  function restore(saved: SerializedState): void {
    // Validate that currentRoomId exists in the loaded level (Requirement 5.2).
    const roomExists = level.rooms.some((r) => r.id === saved.currentRoomId);
    if (!roomExists) {
      throw new StateError(
        `restore: currentRoomId "${saved.currentRoomId}" does not exist in the loaded level`
      );
    }
    current = deepClone(saved);
    session = createSession();
    bus.emit({ type: "state_changed" });
  }

  // ---------------------------------------------------------------------------
  // restart
  // ---------------------------------------------------------------------------

  function restart(): void {
    current = deepClone(frozenInitial);
    session = createSession();
    bus.emit({ type: "state_changed" });
  }

  // ---------------------------------------------------------------------------
  // Public interface
  // ---------------------------------------------------------------------------

  return {
    dispatch,
    get state(): Readonly<GameState> {
      return current;
    },
    on,
    save,
    restore,
    restart,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Deep-clone a plain JSON-serialisable object.
 * GameState is guaranteed to contain only JSON-safe values (no functions,
 * no class instances), so JSON round-trip is a correct and simple clone.
 */
function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
