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

/** Run all structural checks on a parsed level.  Returns every finding.
 *  Implemented in Task 3 (validator.ts). */
export function validateLevel(level: Level): ValidationFinding[] {
  void level;
  throw new Error("not implemented");
}

/** Create an EngineWorld instance from a validated level.
 *  Implemented in Task 6 (engine.ts). */
export function createEngineWorld(level: Level): EngineWorld {
  void level;
  throw new Error("not implemented");
}
