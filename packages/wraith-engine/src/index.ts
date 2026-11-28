// Wraith Engine — public API surface.
// Re-exports all types and the three API functions (stubbed until later tasks).

export const WRAITH_ENGINE_VERSION = "0.0.1";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type {
  Tile,
  Direction,
  InputAction,
  WraithEvent,
  ItemLock,
  CodeLock,
  QuestionLock,
  Lock,
  FlagCondition,
  ItemCondition,
  LockCondition,
  Condition,
  TextVariant,
  BaseObject,
  ItemObject,
  DoorObject,
  TerminalObject,
  NoteObject,
  GhostObject,
  LevelObject,
  EntryPoint,
  Room,
  Level,
  PlayerState,
  RoomState,
  GameState,
  SerializedState,
  ValidationFinding,
  EngineWorld,
} from "./types.js";

// Classes are values, not just types — use a regular export.
export { LoadError, StateError } from "./types.js";

// ---------------------------------------------------------------------------
// API stubs — replaced by real implementations in later tasks
// ---------------------------------------------------------------------------
import type { Level, ValidationFinding, EngineWorld } from "./types.js";
import { LoadError } from "./types.js";

// Real implementation from Task 2
export { loadLevel } from "./loader.js";

// Real implementation from Task 3
export { validateLevel } from "./validator.js";

// Real implementations from Task 4
export { createInitialState, ensureRoomState } from "./state.js";
export { applyMove } from "./movement.js";
export type { MoveResult } from "./movement.js";
export { applyRoomTransition } from "./transition.js";
export type { TransitionResult } from "./transition.js";

// Real implementations from Task 5
export { EventBus } from "./events.js";
export type { EventListener } from "./events.js";
export { mapKeyToAction } from "./input.js";

/** Create an EngineWorld instance from a validated level.
 *  Implemented in Task 6 (engine.ts). */
export function createEngineWorld(level: Level): EngineWorld {
  void level;
  throw new Error("not implemented");
}
