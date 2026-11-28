# Requirements Document

## Introduction

Wraith Engine is a lean TypeScript engine for walkable, data-driven escape-room games. This specification covers Stage 1, the engine world: the level format, loading and structural validation, the grid and walls, player movement and collision, room transitions, and the serialisable game state that later stages (puzzles, story) will extend.

Design rules inherited from the engine core:

- The engine is data-driven: all world content (rooms, grids, objects, exits, start position) lives in level JSON, never in engine code.
- Game logic remains independent of rendering.
- The whole game state is one serialisable object.
- No Hostel 13 story content belongs inside the engine package.
- Flags (added later) only choose which text is shown. They never gate a lock.

This spec deliberately excludes locks, inventory, flags, conditional text and solvability checking, which are specified in the engine-puzzles and engine-story specs. The level schema defined here must already leave room for the fields those specs need (see Requirement 1, criterion 8).

## Glossary

- **Wraith_Engine**: The TypeScript game engine package providing world, puzzle and story systems to game apps.
- **Level**: One complete game defined in one JSON file that holds all of its rooms. Later specs add level-wide fields to it (intro lines, win text, objective variants).
- **Room**: A single walkable space defined by a rectangular grid with walls, objects, exits and named entry points.
- **Grid**: The rectangle of tiles that make up a room, addressed by column and row.
- **Wall**: A tile that blocks player movement.
- **Object**: Anything placed on a tile of a room, with a unique id and a type.
- **Exit**: An object that connects a room to another room. It names a target room and a target Entry_Point. It may be locked or unlocked.
- **Solid_Object**: An object that blocks movement. Every object is solid except an unlocked door (an Exit, or a door that opens an alcove inside the same room).
- **Walkable_Tile**: A grid tile the Player may occupy: inside the grid, not a Wall, and not occupied by a Solid_Object.
- **Entry_Point**: A named tile in a room where the Player appears when arriving through an Exit that names it. A room may have several, for example one in front of each of its doors.
- **Player**: The player-controlled entity that occupies exactly one tile of one room and has a facing direction.
- **Game_State**: The single serialisable object holding the current room, Player position and facing, per-room world changes, the visited-room set and the move counter.
- **Level_Loader**: The engine module that parses level JSON into runtime level objects and rejects invalid files.
- **Validator**: The engine module that performs structural checks on a parsed level.
- **Engine_World**: The Stage 1 subsystem comprising the Level_Loader, the Validator, movement and collision, room transitions and the Game_State.

## Requirements

### Requirement 1: Level format and loading

**User Story:** As a game author, I want to define rooms, grids, walls, objects, exits and the start position in JSON, so that I can build new games without changing engine code.

#### Acceptance Criteria

1. WHEN the Engine_World loads a level file THEN the Level_Loader SHALL parse it into a level containing rooms, each with a grid, walls, objects, exits and named entry points, plus one start room and one start position.
2. WHEN a level file contains a required field that is missing, empty or of the wrong type THEN the Level_Loader SHALL reject the file with an error message that names the file and the specific problem.
3. WHEN a level file contains an object of an unknown type, or two objects with the same id THEN the Level_Loader SHALL reject the file with an error message that names the room, the object and the problem.
4. WHEN a level file contains an exit whose target room does not exist, or whose target entry point does not exist in the target room THEN the Level_Loader SHALL reject the file with an error message that names the exit and the missing target.
5. THE Level_Loader SHALL define and export the level schema as TypeScript types, so that game authors and later stages (puzzles, story) build on the same types.
6. WHEN a level does not define exactly one start room and exactly one start position THEN the Level_Loader SHALL reject the file with an error that describes the problem.
7. WHEN a level file is empty or is not valid JSON THEN the Level_Loader SHALL reject it with an error message that names the file.
8. THE level schema SHALL define these fields as optional, for use by later specs: level-wide intro lines, win text lines and HUD objective variants; per-room entry text; and per-object locks (item, code or question, with locked and wrong-answer messages and a list of answer-source object ids), text variants with conditions, flags to set, and a win-exit marker. WHEN a level file includes them THEN the Level_Loader SHALL accept and preserve them without acting on them.

### Requirement 2: Structural level validation

**User Story:** As a game author, I want structural mistakes in my level caught at load time, so that broken levels never reach the player.

#### Acceptance Criteria

1. WHEN a level is loaded THEN the Validator SHALL check that the start position sits on a Walkable_Tile inside the start room grid.
2. WHEN a level is loaded THEN the Validator SHALL check that every object sits on a tile inside its room grid.
3. WHEN a level is loaded THEN the Validator SHALL check that every exit sits inside its room grid and not on a Wall, and that every entry point sits inside its room grid and not on a Wall. A locked exit is allowed.
4. WHEN a level is loaded THEN the Validator SHALL check that no two objects in the same room occupy the same tile, and that no object, including an exit, occupies the start position or any entry point.
5. WHEN a level is loaded THEN the Validator SHALL check that every room is reachable from the start room through exits, treating locked exits as passable, and SHALL report each unreachable room by name.
6. WHEN validation runs THEN the Validator SHALL run every check and report all findings instead of stopping at the first failure, and WHEN any check fails THEN the Engine_World SHALL reject the level before gameplay starts.

### Requirement 3: Player movement and collision

**User Story:** As a player, I want to walk around a room with the keyboard, so that exploring feels like a real game.

#### Acceptance Criteria

1. WHEN the player presses a movement key (W, A, S, D or an arrow key) THEN the Engine_World SHALL move the Player exactly one tile in that direction, provided the target tile is a Walkable_Tile in the same room.
2. WHEN the target tile is outside the grid, a Wall, or a Solid_Object THEN the Engine_World SHALL keep the Player on its current tile.
3. WHEN the player presses a movement key and the move is blocked THEN the Engine_World SHALL still update the Player facing direction to match the pressed direction.
4. WHEN the Player attempts to move onto a locked exit THEN the Engine_World SHALL keep the Player in the current room. The locked message and unlock behaviour belong to the engine-puzzles spec.
5. THE Engine_World SHALL never place the Player on a tile that is outside the grid, a Wall or a Solid_Object, for any sequence of inputs.
6. WHEN the Player completes a move to a new tile THEN the Engine_World SHALL increment the move counter by exactly one. Blocked moves and facing changes SHALL NOT change the move counter.
7. WHEN the player presses more than one movement key in a single input tick THEN the Engine_World SHALL apply at most one tile move per tick.

### Requirement 4: Room transitions

**User Story:** As a player, I want to move between connected rooms, so that the game feels like one continuous place.

#### Acceptance Criteria

1. WHEN the Player steps on an unlocked exit THEN the Engine_World SHALL load the target room and place the Player on the entry point named by that exit, in a single atomic transition.
2. WHEN a room transition completes THEN the Player SHALL stand on a free tile that is not an exit, as guaranteed by validation (Requirement 2, criteria 3 and 4).
3. WHEN the Player returns to a previously visited room THEN the Engine_World SHALL preserve every earlier change made to that room (objects removed from the room, unlocked exits), without resetting the room.
4. WHEN a room transition completes THEN the Engine_World SHALL record the visited state of the target room, so later stages (engine-story) can show entry text once per first visit.
5. WHEN a room transition completes THEN the Engine_World SHALL emit a room-change event to the rendering layer, so the app can redraw and announce the change. The engine itself SHALL NOT touch the DOM.

### Requirement 5: Serialisable game state

**User Story:** As a developer, I want the entire world state in one serialisable object, so that saving, loading, testing and restart all operate on one structure.

#### Acceptance Criteria

1. THE Engine_World SHALL keep the entire world state in one plain serialisable object containing at least: the current room id, the Player position and facing, the per-room object states, the visited-room set and the move counter.
2. WHEN the game state is serialised to JSON and restored THEN the restored state SHALL reproduce the same current room, Player position, facing, room changes, visited rooms and move counter as before serialisation.
3. WHEN the player chooses restart THEN the Engine_World SHALL rebuild the state from the originally loaded level data, returning the Player to the start position with a visited-room history containing only the start room and a zeroed move counter.
4. WHEN the engine mutates state THEN the Engine_World SHALL mutate only through engine functions, never through direct external writes to the state object.
5. THE Engine_World SHALL expose the state to consumers through a read-only type, so that apps and later stages read state without breaking invariants.

### Requirement 6: Keyboard input and event surface

**User Story:** As a player who uses a keyboard, I want to control all world actions without a mouse, so that the game is playable end to end from the keyboard.

#### Acceptance Criteria

1. THE app SHALL own the keyboard listeners and forward normalised input actions to the Engine_World, so that the engine contains no DOM listeners.
2. THE Engine_World SHALL expose a pure input-to-action mapping for the movement keys, so that apps can wire keyboard, on-screen or alternative inputs to the same actions.
3. WHEN an input action does not map to a supported action THEN the Engine_World SHALL ignore it without changing any state.
4. THE Engine_World SHALL emit an event for every completed move, blocked move and room transition, so the app can update rendering and the live region. The engine SHALL perform no rendering itself.

### Requirement 7: Test level fixture

**User Story:** As a developer, I want a small engine-agnostic test level, so that world behaviour is verifiable without Hostel 13 content.

#### Acceptance Criteria

1. THE Engine_World SHALL ship a small demo level fixture with at least three connected rooms, walls, a start position, one locked exit placeholder, and one room connected to two others through two different doors, each arriving at its own entry point. The fixture SHALL contain no story content tied to any app.
2. WHEN the demo level is loaded THEN the Level_Loader SHALL accept it, and the Validator SHALL report no structural errors.
3. WHEN the demo level is played through the engine world API THEN the Player SHALL be able to walk in every room and cross every unlocked exit in both directions, arriving at the correct entry point each time.

## Testing requirements

Use Vitest and fast-check (property-based testing) on the engine world package.

Include tests for:

- Level loading: a valid file parses; each invalid shape (missing field, unknown object type, duplicate object id, missing exit target, missing entry point, not exactly one start, invalid JSON) is rejected with a named error. A file with the optional later-stage fields loads and preserves them.
- Structural validation: every check reports each finding, unreachable rooms are named, objects on the same tile are rejected, an object or exit on an entry point is rejected, and a locked exit does not cause a false unreachable-room report.
- Movement property: any sequence of random moves, blocked or not, keeps the Player on a Walkable_Tile inside the grid and updates facing to the last pressed direction.
- Movement atomicity: at most one tile move per input tick.
- Move counter: equals the number of completed tile moves and is never negative.
- Room transitions: stepping on an unlocked exit moves the Player to the entry point named by that exit; returning through each door of a hub room arrives at the right entry point; room changes persist across revisits.
- Round trip: serialise state to JSON, restore, and observe identical state (property-based over random action sequences).
- Restart: state equals the initial state after any random action sequence followed by restart.

## Restrictions

- Do not implement locks, inventory, flags, conditional text or solvability checking; those belong to the engine-puzzles and engine-story specs.
- Do not hardcode Hostel 13 or Escape the Exam content in the engine.
- Do not add DOM, canvas or rendering logic inside the engine package.
- Do not add combat, timers or unrelated mechanics.
- Do not change the shared level schema in ways that break the later puzzle and story specs.
