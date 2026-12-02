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
// API — real implementations
// ---------------------------------------------------------------------------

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

// Real implementation from Task 6
export { createEngineWorld } from "./engine.js";

// Demo level fixture — plain JSON, safe to import directly (resolveJsonModule)
import demoLevelJson from "./fixtures/demo-level.json";
export { demoLevelJson };

// engine-puzzles stage — interaction and inventory
export {
  getFacingTarget,
  interact,
  createSession,
} from "./interaction.js";
export type {
  InteractionSession,
  InteractionOutcome,
  InteractionResult,
} from "./interaction.js";
export {
  pickup,
  hasItem,
  removeItem,
  listInventory,
} from "./inventory.js";
export type { InventoryEntry } from "./inventory.js";

// engine-story stage — conditional text
export { matches, selectVariant, applySetFlags } from "./variants.js";

// engine-puzzles stage — locks
export {
  isUnlocked,
  unlock,
  checkItemLock,
  tryCode,
  tryAnswer,
} from "./locks.js";
export type { LockCheckResult } from "./locks.js";
