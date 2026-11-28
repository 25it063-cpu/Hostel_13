# Design Document: Engine World

## Overview

Engine_World is Stage 1 of the Wraith Engine TypeScript package. It is responsible for everything below the surface of a running game: loading and validating a level file, tracking player position and facing, enforcing movement rules and collision, moving the player between rooms, and maintaining the single serialisable `Game_State` that all later stages (puzzles, story) extend.

The guiding principle is strict separation between game logic and rendering. The engine owns no DOM, no canvas, and no CSS. It publishes typed events; the host application consumes those events and decides what to draw. This boundary keeps the engine testable in pure Node / Vitest without a browser, and lets any future renderer replace the current one without touching engine code.

A second guiding principle is the data-driven contract: all world content (rooms, grids, walls, objects, exits, entry points, start position) lives in a single level JSON file. The engine reads that file at startup and executes its rules. No game-specific logic lives inside the engine package.

## Architecture

```mermaid
graph TD
  A[Level JSON file] --> B[Level_Loader]
  B --> C{Parsed Level}
  C --> D[Validator]
  D --> E[Engine_World runtime]
  F[App input handler] -->|InputAction| E
  E -->|WraithEvent| G[App rendering / aria layer]
  E --> H[Game_State]
  H -->|read-only snapshot| G
```

### Subsystems

| Subsystem | Responsibility |
|---|---|
| `Level_Loader` | Parse JSON → typed `Level` object; reject on schema errors |
| `Validator` | Structural checks after parse; report all findings before gameplay |
| `Movement` | Apply `InputAction` to `Game_State`; enforce walkability, facing, move counter |
| `RoomTransition` | Detect unlocked-exit step, switch current room, place player at entry point |
| `StateManager` | Own `Game_State` mutations; expose read-only snapshot; support save / restore / restart |
| `EventBus` | Emit `WraithEvent` values to registered listeners; no DOM dependency |

All subsystems are pure TypeScript functions or classes. None imports a browser API.

## Components and Interfaces

### InputAction

The app translates raw keyboard events into an `InputAction` before calling the engine. The engine never reads `KeyboardEvent`.

```typescript
type Direction = "north" | "south" | "east" | "west";

type InputAction =
  | { type: "move"; direction: Direction }
  | { type: "interact" }
  | { type: "open_inventory" }
  | { type: "restart" };
```

### WraithEvent

The engine emits events after each mutation. The app subscribes and redraws.

```typescript
type WraithEvent =
  | { type: "move_completed"; from: Tile; to: Tile }
  | { type: "move_blocked"; attempted: Tile; facing: Direction }
  | { type: "room_changed"; roomId: string; entryPoint: string; firstVisit: boolean }
  | { type: "state_changed" };
```

`room_changed` carries `firstVisit` so the story layer can show entry text exactly once without duplicating visited-room logic.

### Level_Loader public interface

```typescript
/** Parses raw JSON text and returns a validated Level or throws LoadError. */
function loadLevel(json: string, fileName?: string): Level;
```

`LoadError` is a typed error with a `message` string and optional `file`, `room`, and `objectId` fields so callers can surface precise diagnostics.

### Validator public interface

```typescript
/** Runs all structural checks on a parsed Level. Returns all findings. */
function validateLevel(level: Level): ValidationFinding[];

type ValidationFinding = {
  severity: "error" | "warning";
  message: string;
  roomId?: string;
  objectId?: string;
};
```

Validation always runs every check and collects all findings. The engine rejects the level if any `severity === "error"` finding exists.

### Engine_World public interface

```typescript
/** Create an Engine_World instance from a validated level. */
function createEngineWorld(level: Level): EngineWorld;

interface EngineWorld {
  /** Apply one input action. Emits events. */
  dispatch(action: InputAction): void;

  /** Read-only snapshot of the current state. */
  readonly state: Readonly<GameState>;

  /** Subscribe to engine events. Returns an unsubscribe function. */
  on(listener: (event: WraithEvent) => void): () => void;

  /** Serialise the current state to a plain JSON-safe object. */
  save(): SerializedState;

  /** Restore a previously saved state (same level assumed). */
  restore(saved: SerializedState): void;

  /** Reset to the initial state derived from the level. */
  restart(): void;
}
```

### Movement rules

The `Movement` subsystem answers one question per tick: given the current `GameState` and a `Direction`, what is the next `GameState`?

1. Compute target tile: `(player.col + dc, player.row + dr)`.
2. If target is outside the grid → blocked.
3. If target is a wall tile → blocked.
4. If target is occupied by a solid object → blocked.
   - A door (exit or alcove door) is solid only if it has a lock that is not in `unlockedObjectIds`. A door with no lock is never solid.
   - An unlocked exit (has `targetRoom`) triggers a room transition instead of a normal move.
   - An unlocked alcove door (no `targetRoom`) is just a walkable tile with no transition.
5. If not blocked:
   - Update `player.position` to target tile.
   - Increment `moveCounter` by 1.
   - If target tile is an unlocked exit, hand off to `RoomTransition`.
6. Always update `player.facing` to the pressed direction, blocked or not.
7. Emit `move_completed` or `move_blocked` as appropriate.

At most one tile move is applied per `dispatch` call regardless of how many directions the app forwards.

### RoomTransition rules

1. Identify the exit object at the player's new tile.
2. Look up `exit.targetRoom` in the level's room map.
3. Look up `exit.targetEntryPoint` in the target room's `entryPoints` map.
4. Set `state.currentRoomId` to the target room.
5. Set `state.player.position` to the entry-point tile.
6. Add target room to `state.visitedRooms`.
7. Emit `room_changed`.

The transition is atomic: either all five mutations happen or none do.

## Data Models

### Level schema (TypeScript types)

The Level schema is the contract between game authors and the engine. Types are exported from the engine package so puzzle and story stages build on them without redefinition.

```typescript
// ---- Primitives ----

/** Zero-indexed column and row. */
type Tile = { col: number; row: number };

type Direction = "north" | "south" | "east" | "west";

// ---- Locks (optional — handled by engine-puzzles) ----

type ItemLock = {
  type: "item";
  requiredItemId: string;
  consumed?: boolean;             // default false
  lockedMessage: string;
  lockedSpeaker?: string;
};

type CodeLock = {
  type: "code";
  correctCode: string;            // digits string, any length
  lockedMessage: string;
  lockedSpeaker?: string;
  wrongMessage: string;
  wrongSpeaker?: string;
  answerSourceIds: string[];      // object ids that reveal the code
};

type QuestionLock = {
  type: "question";
  prompt: string;
  options: [string, string, string, string]; // exactly 4
  correctIndex: 0 | 1 | 2 | 3;
  hint: string;
  lockedMessage: string;
  lockedSpeaker?: string;
  wrongMessage: string;
  wrongSpeaker?: string;
  answerSourceIds: string[];
};

type Lock = ItemLock | CodeLock | QuestionLock;

// ---- Text variants (optional — handled by engine-story) ----

type FlagCondition  = { flag: string; set: boolean };
type ItemCondition  = { item: string; carried: boolean };
type LockCondition  = { lock: string; unlocked: boolean };
type Condition = FlagCondition | ItemCondition | LockCondition;

type TextVariant = {
  conditions?: Condition[];   // all must hold; empty/absent = always matches (default)
  text: string | string[];    // string[] for multi-line ghost dialogue
  setFlags?: string[];
  winExit?: boolean;          // marks this interaction as a win exit trigger
};

// ---- Objects ----

/** Base fields shared by every object. */
type BaseObject = {
  id: string;       // unique within the level
  type: "item" | "door" | "terminal" | "note" | "ghost";
  position: Tile;
};

type ItemObject = BaseObject & {
  type: "item";
  name: string;
  description: string;
  // No variants on items; engine-puzzles handles pickup interaction.
};

type DoorObject = BaseObject & {
  type: "door";
  targetRoom?: string;        // absent for alcove doors (same-room reveals)
  targetEntryPoint?: string;  // must be set when targetRoom is set
  lock?: Lock;
  winExit?: boolean;
};

type TerminalObject = BaseObject & {
  type: "terminal";
  variants: TextVariant[];    // last variant must be the default (no conditions)
};

type NoteObject = BaseObject & {
  type: "note";
  variants: TextVariant[];
};

type GhostObject = BaseObject & {
  type: "ghost";
  characterId: string;        // same characterId → same ghost across rooms
  variants: TextVariant[];    // each variant's text may be string[] for multi-line
};

type LevelObject = ItemObject | DoorObject | TerminalObject | NoteObject | GhostObject;

// ---- Exit (door that connects rooms) ----
// An Exit is a DoorObject where targetRoom and targetEntryPoint are set.
// Treated as a Solid_Object when locked; passable when unlocked.

// ---- Entry points ----

type EntryPoint = {
  name: string;
  position: Tile;
};

// ---- Room ----

type Room = {
  id: string;
  width: number;              // number of columns
  height: number;             // number of rows
  walls: Tile[];              // tiles the player may never enter
  objects: LevelObject[];     // unique ids across the whole level
  entryPoints: EntryPoint[];  // named spawn tiles for arriving via an exit
  entryText?: TextVariant[];  // shown once on first visit (engine-story)
};

// ---- Level ----

type Level = {
  startRoom: string;          // id of the room where the player spawns
  startPosition: Tile;        // tile in startRoom where the player spawns
  rooms: Room[];              // all rooms; ids must be unique

  // Optional fields preserved by Level_Loader, acted on by later stages:
  introLines?: string[];              // shown in dialog at game start (engine-story)
  winTextLines?: string[];            // shown on win screen (engine-story)
  hudObjectives?: TextVariant[];      // HUD text chosen by variant rules (engine-story)
};
```

**Key schema rules enforced at load time:**
- Every `LevelObject.id` is unique within the entire level (across all rooms).
- Every `DoorObject` with a `targetRoom` must also have a `targetEntryPoint`, and both must resolve to real objects in the level.
- `walls` and object positions must fall within `[0, width) × [0, height)`.
- `startRoom` must name a room that exists; `startPosition` must be walkable.
- Objects with `type: "terminal"` or `type: "note"` whose `variants` array is absent or empty are rejected.

### Game_State

`Game_State` is the single serialisable runtime object. It holds no functions and no class instances — only plain data, so `JSON.stringify` / `JSON.parse` roundtrips it losslessly.

```typescript
type PlayerState = {
  position: Tile;
  facing: Direction;
};

/** Per-room mutable state: which objects are still present. */
type RoomState = {
  /** Object ids that have been removed from the room (picked up, consumed). */
  removedObjectIds: string[];
  /** Object ids whose lock has been opened. */
  unlockedObjectIds: string[];
};

type GameState = {
  currentRoomId: string;
  player: PlayerState;
  moveCounter: number;
  visitedRooms: string[];         // room ids, in order of first visit
  roomStates: Record<string, RoomState>; // keyed by room id

  // Extended by engine-puzzles:
  inventory: string[];            // item ids

  // Extended by engine-story:
  flags: string[];                // flag names that have been set
};
```

`roomStates` accumulates entries lazily: a room not yet visited has no entry. When a room is first entered, an empty `RoomState` is inserted.

The `StateManager` exposes `Game_State` to consumers as `Readonly<GameState>` to prevent accidental external mutation.

### SerializedState

```typescript
/** Plain JSON-safe snapshot. Identical structure to GameState; named separately for clarity. */
type SerializedState = GameState;
```

Saving is `JSON.stringify(engine.save())`. Restoring is `engine.restore(JSON.parse(savedString))`.

### Demo level fixture

A small level with no Hostel 13 content, stored at `packages/wraith-engine/src/fixtures/demo-level.json`. It contains:
- Three rooms: `lobby`, `east_wing`, `north_room`.
- `lobby` has two exits — one to `east_wing` (entry point `from_lobby_east`) and one to `north_room` (entry point `from_lobby_north`), making it the hub room with two separate entry points in both target rooms.
- One locked-exit placeholder on the `north_room` → `lobby` return door (lock field present but engine-world does not act on it; puzzles spec activates it).
- Walls on the perimeter of each room.
- One `note` object per room (unique ids across the level).
- `startRoom: "lobby"`, `startPosition` on a walkable interior tile.
- Optional fields (`introLines`, `winTextLines`, `hudObjectives`) present with placeholder content, to verify `Level_Loader` preserves them.

## Module Structure

```
packages/wraith-engine/src/
├── index.ts                  # Public API re-exports
├── types.ts                  # All exported TypeScript types (Level, GameState, …)
├── loader.ts                 # loadLevel() — JSON parse + schema validation
├── validator.ts              # validateLevel() — structural checks
├── state.ts                  # createInitialState(), StateManager
├── movement.ts               # applyMove() — collision, facing, counter
├── transition.ts             # applyRoomTransition() — room switch
├── engine.ts                 # createEngineWorld() — wires subsystems together
├── events.ts                 # EventBus, WraithEvent types
├── input.ts                  # Direction/InputAction types, key-to-action map
└── fixtures/
    └── demo-level.json       # Standalone test fixture
```

`index.ts` re-exports only the public surface: `createEngineWorld`, `loadLevel`, `validateLevel`, and all types. Internal modules are not part of the public API.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property reflection (consolidation decisions):** The prework identified "blocked move keeps position" (3.2), "locked exit keeps player in room" (3.4) and "never on wall/solid/out-of-bounds" (3.5) as one invariant, so they are combined into a single walkability property (Property 4). "Exit/entry on wall" and "object in bounds" checks are combined into one validation property (Property 2). Loader rejection conditions (1.2, 1.3, 1.4, 1.6, 1.7) are combined into one rejection property over all corruptions (Property 1). The one-tile-per-tick property is kept separate from walkability because it constrains atomicity, not safety. Round-trip properties for level data (1.1, 1.8) and for game state (5.2) are separate because they validate different objects.

### Property 1: Invalid levels are always rejected with a named error

*For any* structurally invalid level file — any combination of a missing or mistyped required field, an unknown object type, a duplicate object id, an exit with a missing target room or entry point, zero or multiple starts, or non-JSON content — `loadLevel` SHALL throw a `LoadError` whose message names the specific problem, and no partial level SHALL be returned.

**Validates: Requirements 1.2, 1.3, 1.4, 1.6, 1.7**

### Property 2: Every out-of-bounds or colliding placement is reported

*For any* level in which an object, exit or entry point sits outside its room grid or on a wall, or two objects in the same room occupy one tile, or an object occupies the start position or an entry point, or an entry point sits on an exit tile, or entry point names are duplicated within a room, `validateLevel` SHALL return a finding identifying the room and object, and every such violation in the level SHALL appear in the returned findings (no early exit).

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.6**

### Property 3: Valid levels round-trip through the loader

*For any* valid level — including levels that use the optional later-stage fields (`introLines`, `winTextLines`, `hudObjectives`, `entryText`, `locks`, `variants`, `setFlags`, `winExit`) in any combination — `loadLevel` SHALL succeed and the parsed level SHALL preserve every field's value unchanged, without the engine acting on the optional fields.

**Validates: Requirements 1.1, 1.8**

### Property 4: Movement keeps the player on a walkable tile

*For any* valid level and any sequence of random `move` input actions, the player's position after every action SHALL be a walkable tile inside the current room's grid (not a wall, not outside bounds, not occupied by a solid object, where a door is solid only if it has a lock that is not in unlockedObjectIds; doors with no lock are walkable, and an unlocked alcove door is a walkable tile with no transition), and when a move is blocked the position SHALL remain unchanged.

**Validates: Requirements 3.1, 3.2, 3.4, 3.5**

### Property 5: Facing always matches last pressed direction

*For any* sequence of `move` actions, blocked or not, the player's facing direction after each action SHALL equal the direction of that action.

**Validates: Requirements 3.3**

### Property 6: Move counter equals completed moves

*For any* sequence of `move` actions, the `moveCounter` SHALL equal the number of actions that resulted in a tile change (non-blocked moves), never negative.

**Validates: Requirements 3.6**

### Property 7: At most one tile move per dispatch

*For any* `dispatch` call with a `move` action, the player's Manhattan distance from their previous tile SHALL be at most 1.

**Validates: Requirements 3.7**

### Property 8: State serialisation round-trip

*For any* `GameState` reached by any sequence of random actions, serialising to JSON and restoring SHALL produce a state that is deeply equal to the original on all fields: `currentRoomId`, `player`, `moveCounter`, `visitedRooms`, `roomStates`, `inventory`, and `flags`.

**Validates: Requirements 5.2**

### Property 9: Restart returns to initial state

*For any* sequence of random actions followed by a `restart` action, the resulting `GameState` SHALL equal the state produced by `createInitialState` from the same level (start room, start position, zeroed counter, visited rooms containing only the start room, empty roomStates, empty inventory, empty flags).

**Validates: Requirements 5.3**

### Property 10: Room transition places player at the named entry point

*For any* unlocked exit stepped onto, the player's position after the transition SHALL exactly equal the `position` of the `EntryPoint` named by `exit.targetEntryPoint` in the target room, the current room SHALL be `exit.targetRoom`, the target room SHALL be recorded as visited, and the entry-point tile SHALL not be an exit.

**Validates: Requirements 4.1, 4.2, 4.4**

### Property 11: Per-room changes persist across revisits

*For any* sequence of actions that removes objects or unlocks doors in a room R and then returns to R via any path, the `roomStates[R].removedObjectIds` and `roomStates[R].unlockedObjectIds` sets SHALL contain at least the ids that were mutated during the first visit (never shrink).

**Validates: Requirements 4.3**

### Property 12: Unreachable rooms are reported by name

*For any* level whose exit graph leaves room R unreachable from the start room when locked exits are treated as passable, `validateLevel` SHALL return a finding naming R; and for any level where R is reachable only through a locked exit, no unreachable finding for R SHALL be returned.

**Validates: Requirements 2.5**

## Error Handling

### Level loading errors

`loadLevel` throws a `LoadError` for every schema violation. The error message names the file (if supplied) and the specific field or object that caused the problem. Engine_World will not start if loading throws.

| Condition | Error text pattern |
|---|---|
| Empty file or invalid JSON | `"{file}": not valid JSON` |
| Missing required field | `"{file}": missing required field "{field}"` |
| Unknown object type | `"{room}": object "{id}" has unknown type "{type}"` |
| Duplicate object id | `level: duplicate object id "{id}" in room "{room}"` |
| Exit target room missing | `"{room}": exit "{id}" targets unknown room "{targetRoom}"` |
| Exit target entry point missing | `"{room}": exit "{id}" targets unknown entry point "{ep}" in room "{targetRoom}"` |
| Not exactly one start room / position | `level: must define exactly one startRoom and one startPosition` |

### Validation findings

`validateLevel` returns a `ValidationFinding[]`. It never throws. After it returns, the caller checks for `severity === "error"` findings and rejects the level if any exist. The validator runs all checks before returning.

| Check | Severity |
|---|---|
| Start position not walkable | error |
| Object outside grid bounds | error |
| Exit / entry point on a wall | error |
| Two objects on the same tile | error |
| Object on start position or entry point | error |
| Entry point sits on an exit tile | error |
| Entry point names not unique within a room | error |
| Unreachable room (treating locked exits as passable) | error |
| Dialogue line ≥ 20 words | warning |
| Note / terminal text ≥ 40 words | warning |

### Runtime

Engine_World does not throw on invalid input actions. If `dispatch` receives an unrecognised action type it ignores it without mutating state (Requirement 6.3). If `restore` receives a serialised state whose `currentRoomId` does not exist in the loaded level, it throws a `StateError` with a descriptive message.

## Testing Strategy

The testing requirements in the spec call for both example-based and property-based tests. The property-based library is **fast-check**, already listed in the testing requirements. Tests run under **Vitest**.

### Unit tests (example-based)

- `loadLevel`: one valid file parses correctly; each invalid shape (missing field, unknown type, duplicate id, bad exit target, missing entry point, not exactly one start, invalid JSON) is rejected with a message naming the problem; a file with optional later-stage fields (`introLines`, `winTextLines`, `hudObjectives`, `entryText`, `lock`, `variants`) loads and those fields are preserved.
- `validateLevel`: each structural check fires when violated; unreachable rooms are named; a locked exit does not cause a false unreachable-room finding; all checks run (not just the first failure).
- `applyMove` / `dispatch`: blocked moves do not change position; facing updates on blocked moves; move counter increments only on completed moves; at most one tile per dispatch.
- Room transitions: stepping on an exit moves the player to the named entry point; the hub room's two doors each arrive at their own entry point; room changes persist across a revisit.
- Restart: state equals `createInitialState` output after any sequence of actions.

### Property-based tests (fast-check)

Each property test runs a minimum of **100 iterations**. Each test is tagged with a comment in the source referencing the design property it validates.

| Tag | Property |
|---|---|
| `Feature: engine-world, Property 1: invalid levels rejected with named error` | Generate valid levels, corrupt one aspect (missing field, unknown type, duplicate id, bad exit target, no/multiple start, invalid JSON); assert LoadError with identifying message |
| `Feature: engine-world, Property 2: out-of-bounds and colliding placements reported` | Generate rooms with objects/exits/entry points at overlapping, out-of-bounds or wall tiles; assert every violation appears in findings |
| `Feature: engine-world, Property 3: valid levels round-trip through the loader` | Generate valid levels with random combinations of optional later-stage fields; assert loadLevel preserves every field unchanged |
| `Feature: engine-world, Property 4: movement keeps player on walkable tile` | Generate random move sequences; assert position is always walkable, blocked moves leave position unchanged |
| `Feature: engine-world, Property 5: facing matches last pressed direction` | Generate random directions; assert facing after each dispatch |
| `Feature: engine-world, Property 6: move counter equals completed moves` | Count non-blocked moves; assert counter |
| `Feature: engine-world, Property 7: at most one tile move per dispatch` | Assert Manhattan distance ≤ 1 per dispatch |
| `Feature: engine-world, Property 8: state serialisation round-trip` | Random action sequence; save; restore; deep equal |
| `Feature: engine-world, Property 9: restart returns to initial state` | Random action sequence; restart; deep equal to initial |
| `Feature: engine-world, Property 10: room transition places player at named entry point` | Drive player to any exit; assert position equals entry-point tile, room and visit recorded |
| `Feature: engine-world, Property 11: per-room changes persist across revisits` | Mutate a room; visit another; return; assert mutations still present |
| `Feature: engine-world, Property 12: unreachable rooms reported by name` | Generate level topologies with disconnected rooms; assert each is named; locked-only paths produce no false finding |

Unit tests additionally cover the smoke/example items from the prework: export surface of `types.ts`, key-to-action mapping, unknown-input no-op, event emission for move/blocked/room-change, demo-level fixture loads with zero validation errors, and a scripted walkthrough crossing every unlocked exit of the demo level in both directions.
