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
} from "./types.js";
import { validateLevel } from "./validator.js";
import { createInitialState } from "./state.js";
import { applyMove } from "./movement.js";
import { EventBus } from "./events.js";
import { LoadError } from "./types.js";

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

      case "restart": {
        restart();
        break;
      }

      case "interact":
      case "open_inventory":
        // Not handled by engine-world stage; silently ignore (Requirement 6.3).
        break;

      default:
        // Unknown action type — ignore without mutating state (Requirement 6.3).
        break;
    }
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
    bus.emit({ type: "state_changed" });
  }

  // ---------------------------------------------------------------------------
  // restart
  // ---------------------------------------------------------------------------

  function restart(): void {
    current = deepClone(frozenInitial);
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
