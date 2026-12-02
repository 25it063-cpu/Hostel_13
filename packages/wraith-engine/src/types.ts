// Wraith Engine — shared TypeScript types for the full engine surface.
// Stage 1 (engine-world): all types are defined here and re-exported from index.ts.
// Later-stage fields (engine-puzzles, engine-story) are marked optional per Requirement 1.8.

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** Zero-indexed column and row within a room grid. */
export type Tile = { col: number; row: number };

export type Direction = "north" | "south" | "east" | "west";

// ---------------------------------------------------------------------------
// Input actions
// ---------------------------------------------------------------------------

/** Normalised input actions forwarded from the app to the engine. The engine
 *  never reads raw keyboard events (Requirement 6.1). */
export type InputAction =
  | { type: "move"; direction: Direction }
  | { type: "interact" }
  | { type: "open_inventory" }
  | { type: "restart" }
  // engine-puzzles (Stage 2) — additive members:
  | { type: "submit_code"; objectId: string; code: string }
  | { type: "submit_answer"; objectId: string; index: 0 | 1 | 2 | 3 }
  /** Alias for `interact` — advancing a multi-line dialogue uses E. */
  | { type: "advance_dialog" };

// ---------------------------------------------------------------------------
// Engine events
// ---------------------------------------------------------------------------

/** Events emitted by the engine after each mutation.  The app subscribes and
 *  redraws; the engine never touches the DOM (Requirement 6.4). */
export type WraithEvent =
  | { type: "move_completed"; from: Tile; to: Tile }
  | { type: "move_blocked"; attempted: Tile; facing: Direction }
  | { type: "room_changed"; roomId: string; entryPoint: string; firstVisit: boolean }
  | { type: "state_changed"; hudText?: string }
  | { type: "win_screen"; lines: string[]; moves: number }
  // engine-puzzles (Stage 2) — additive members:
  | { type: "dialog_text"; objectId: string; speaker?: string; text: string; lineIndex?: number; lineCount?: number }
  | { type: "dialog_advanced"; objectId: string; lineIndex: number }
  | { type: "inventory_opened" }
  | { type: "item_picked_up"; itemId: string; name: string }
  | { type: "item_consumed"; itemId: string }
  | { type: "lock_prompt"; objectId: string; kind: "code" | "question"; prompt?: string; message?: string; speaker?: string; options?: [string, string, string, string] }
  | { type: "lock_result"; objectId: string; unlocked: boolean; message: string; speaker?: string; hint?: string }
  | { type: "door_unlocked"; objectId: string }
  | { type: "alcove_opened"; objectId: string };

// ---------------------------------------------------------------------------
// Locks  (optional — activated by engine-puzzles spec)
// ---------------------------------------------------------------------------

export type ItemLock = {
  type: "item";
  requiredItemId: string;
  /** Whether the item is consumed on use. Defaults to false. */
  consumed?: boolean;
  lockedMessage: string;
  lockedSpeaker?: string;
};

export type CodeLock = {
  type: "code";
  /** Digit string of any length. */
  correctCode: string;
  lockedMessage: string;
  lockedSpeaker?: string;
  wrongMessage: string;
  wrongSpeaker?: string;
  /** Object ids whose interaction reveals the correct code. */
  answerSourceIds: string[];
};

export type QuestionLock = {
  type: "question";
  prompt: string;
  /** Exactly four answer options. */
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
  lockedMessage: string;
  lockedSpeaker?: string;
  wrongMessage: string;
  wrongSpeaker?: string;
  /** Object ids whose interaction reveals the answer. */
  answerSourceIds: string[];
};

export type Lock = ItemLock | CodeLock | QuestionLock;

// ---------------------------------------------------------------------------
// Text variant conditions  (optional — activated by engine-story spec)
// ---------------------------------------------------------------------------

export type FlagCondition  = { flag: string; set: boolean };
export type ItemCondition  = { item: string; carried: boolean };
export type LockCondition  = { lock: string; unlocked: boolean };
export type Condition = FlagCondition | ItemCondition | LockCondition;

/** A single conditional text entry.  All conditions must hold; absent or empty
 *  conditions means this variant always matches (the "default" case). */
export type TextVariant = {
  /** All conditions must be true for this variant to be selected. */
  conditions?: Condition[];
  /** Text to display.  string[] represents multi-line ghost dialogue. */
  text: string | string[];
  /** Flag names to set when this variant is activated (engine-story). */
  setFlags?: string[];
  /** If true, interacting with this variant triggers the win exit (engine-story). */
  winExit?: boolean;
};

// ---------------------------------------------------------------------------
// Level objects
// ---------------------------------------------------------------------------

/** Fields shared by every object in the level. */
export type BaseObject = {
  /** Unique within the entire level (not just the room). */
  id: string;
  type: "item" | "door" | "terminal" | "note" | "ghost";
  position: Tile;
};

export type ItemObject = BaseObject & {
  type: "item";
  name: string;
  description: string;
};

export type DoorObject = BaseObject & {
  type: "door";
  /** Present when this door connects to another room (an Exit). */
  targetRoom?: string;
  /** Must be set whenever targetRoom is set. */
  targetEntryPoint?: string;
  /** Lock definition (engine-puzzles).  Absent means unlocked/no-lock. */
  lock?: Lock;
  /** If true, winning the game requires passing through this exit (engine-story). */
  winExit?: boolean;
};

export type TerminalObject = BaseObject & {
  type: "terminal";
  variants: TextVariant[];
};

export type NoteObject = BaseObject & {
  type: "note";
  variants: TextVariant[];
};

export type GhostObject = BaseObject & {
  type: "ghost";
  /** Same characterId across rooms means the same ghost character. */
  characterId: string;
  variants: TextVariant[];
};

export type LevelObject =
  | ItemObject
  | DoorObject
  | TerminalObject
  | NoteObject
  | GhostObject;

// ---------------------------------------------------------------------------
// Entry points and rooms
// ---------------------------------------------------------------------------

/** A named spawn tile used when arriving via an exit that references it. */
export type EntryPoint = {
  name: string;
  position: Tile;
};

export type Room = {
  id: string;
  /** Number of columns in the grid. */
  width: number;
  /** Number of rows in the grid. */
  height: number;
  /** Tiles the player may never enter. */
  walls: Tile[];
  /** All objects placed in this room.  IDs must be unique across the whole level. */
  objects: LevelObject[];
  /** Named spawn tiles for players arriving via exits. */
  entryPoints: EntryPoint[];
  /** Shown once on first visit (engine-story). Optional per Requirement 1.8. */
  entryText?: TextVariant[];
};

// ---------------------------------------------------------------------------
// Level
// ---------------------------------------------------------------------------

export type Level = {
  /** ID of the room where the player spawns at game start. */
  startRoom: string;
  /** Tile in startRoom where the player spawns. */
  startPosition: Tile;
  /** All rooms in this level; IDs must be unique. */
  rooms: Room[];

  // --- Optional later-stage fields (engine-story) — Requirement 1.8 ---
  /** Lines shown in dialog at game start. */
  introLines?: string[];
  /** Lines shown on the win screen. */
  winTextLines?: string[];
  /** HUD text chosen by variant rules. */
  hudObjectives?: TextVariant[];
};

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

export type PlayerState = {
  position: Tile;
  facing: Direction;
};

/** Per-room mutable state accumulated during play. */
export type RoomState = {
  /** Object ids that have been removed from the room (picked up / consumed). */
  removedObjectIds: string[];
  /** Object ids whose lock has been opened. */
  unlockedObjectIds: string[];
};

/** The single serialisable runtime object.  Holds no functions or class
 *  instances — plain data only so JSON.stringify / JSON.parse roundtrip it. */
export type GameState = {
  currentRoomId: string;
  player: PlayerState;
  moveCounter: number;
  /** Room IDs in order of first visit. */
  visitedRooms: string[];
  /** Keyed by room ID; entries created lazily on first visit. */
  roomStates: Record<string, RoomState>;

  // Extended by engine-puzzles:
  /** Item IDs currently in the player's inventory. */
  inventory: string[];

  // Extended by engine-story:
  /** Flag names that have been set during play. */
  flags: string[];
};

/** Plain JSON-safe snapshot — identical structure to GameState; named
 *  separately for readability at call sites. */
export type SerializedState = GameState;

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

/** Thrown by loadLevel() for any schema or structural violation.  The optional
 *  fields allow callers to surface precise diagnostics. */
export class LoadError extends Error {
  readonly file?: string;
  readonly room?: string;
  readonly objectId?: string;

  constructor(
    message: string,
    extras?: { file?: string; room?: string; objectId?: string }
  ) {
    super(message);
    this.name = "LoadError";
    this.file = extras?.file;
    this.room = extras?.room;
    this.objectId = extras?.objectId;
  }
}

/** Thrown by EngineWorld.restore() when the serialised state references a room
 *  that does not exist in the loaded level. */
export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StateError";
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** A single finding returned by validateLevel().  The validator always runs
 *  every check and collects all findings before returning (Requirement 2.6). */
export type ValidationFinding = {
  severity: "error" | "warning";
  message: string;
  roomId?: string;
  objectId?: string;
};

// ---------------------------------------------------------------------------
// Engine world public interface
// ---------------------------------------------------------------------------

export interface EngineWorld {
  /** Apply one input action.  Emits the appropriate WraithEvent(s). */
  dispatch(action: InputAction): void;

  /** Read-only snapshot of the current game state (Requirement 5.5). */
  readonly state: Readonly<GameState>;

  /** Subscribe to engine events.  Returns an unsubscribe function. */
  on(listener: (event: WraithEvent) => void): () => void;

  /** Serialise the current state to a plain JSON-safe object. */
  save(): SerializedState;

  /** Restore a previously saved state (same level assumed).
   *  Throws StateError if currentRoomId does not exist in the loaded level. */
  restore(saved: SerializedState): void;

  /** Reset to the initial state derived from the level. */
  restart(): void;

  /** Begin a new game: emits intro lines and start-room entry text. */
  start(): void;
}
