# Requirements Document: Engine Core

## Introduction
Wraith Engine is a lean TypeScript skeleton for walkable, data-driven escape-room games. This spec covers the core game logic and level format: loading games, moving around, interacting, collecting items, opening locks, and choosing text from game progress. Rendering polish, theming and the two apps come in later specs.

Terms:
- A **game** is one manifest file plus several room files. The manifest holds the start room, intro lines, win text lines and HUD objective variants.
- A **room** is one JSON file with a grid, walls, objects, locks, exits and entry text.

Design rule: **flags only choose which text is shown. They never gate a lock.** Progress depends only on items, codes and answers, so story text can never cause a softlock.

## Requirements

### Requirement 1: Game loading and validation
**User Story:** As a game author, I want to define a game in JSON files, so that I can make new games without changing engine code.

#### Acceptance Criteria
1. WHEN a game is loaded THEN the system SHALL parse the manifest and every room file it lists, each room with a grid, walls, objects, locks, exits and a start or entry position.
2. WHEN a file breaks the schema (missing field, unknown object type, duplicate object id, out-of-bounds position) THEN the system SHALL reject it with an error that names the file and the problem.
3. WHEN a game is validated THEN the system SHALL check that every exit, object and start position sits on a walkable tile.
4. WHEN a game is validated THEN the system SHALL check, with a reachability search over all rooms, that the win exit can be reached from the start. In the search, an item is available once its object is reachable, and a code or answer is available once the notes, terminals or ghosts it declares as its sources have been reached. The check SHALL accept any order of optional rooms. Every code and question lock SHALL declare these answer sources in its data.
5. WHEN a game is validated THEN the system SHALL warn if any dialogue line has 20 or more words, or any note or terminal text has 40 or more words.
6. WHEN `npm run validate-levels` runs THEN the system SHALL report every invalid game and exit with a failure code if any exist.
7. WHEN a game is validated THEN the system SHALL check that every exit points to an existing room and an existing, walkable entry tile.

### Requirement 2: Player movement and collision
**User Story:** As a player, I want to walk around a room, so that exploring feels like a real game.

#### Acceptance Criteria
1. WHEN the player presses a movement key (WASD or arrows) THEN the system SHALL move the player one tile in that direction.
2. WHEN the target tile is a wall, an object, a locked door or outside the grid THEN the system SHALL keep the player where they are.
3. WHEN the player moves THEN the system SHALL update facing direction even if the move is blocked.
4. The system SHALL never place the player on a wall tile or an object tile at any time.

### Requirement 3: Interaction with objects
**User Story:** As a player, I want to interact with things I find, so that I can solve puzzles.

#### Acceptance Criteria
1. WHEN the player presses E and faces an interactable object on the adjacent tile THEN the system SHALL trigger that object's interaction.
2. WHEN nothing interactable is in front of the player THEN the system SHALL do nothing.
3. WHEN an interaction produces text THEN the system SHALL show it in the dialog box and announce it in the live region.
4. The system SHALL support these object types: item, door, terminal, note and ghost.
5. WHEN the player reads a note or terminal THEN the system SHALL show its text and leave it in place, so it can be read again at any time.
6. WHEN a ghost speaks a multi-line conversation THEN the system SHALL show the lines in order, advancing one line per press of E.
7. The system SHALL allow the same ghost character to appear in several rooms, each with its own dialogue.
8. Ghosts SHALL be stationary. They never move, chase, block the player or cause harm.

### Requirement 4: Inventory
**User Story:** As a player, I want to carry items, so that I can use them on locks later.

#### Acceptance Criteria
1. WHEN the player interacts with an item THEN the system SHALL add it to the inventory and remove it from the room.
2. WHEN the player opens inventory (I) THEN the system SHALL list all carried items with names and short descriptions.
3. The system SHALL never allow the same item to exist twice (once in a room and once in inventory, or twice in inventory).
4. The system SHALL never allow the inventory count to go below zero.

### Requirement 5: Locks and unlocking
**User Story:** As a game author, I want different kinds of locks, so that puzzles stay varied and the same engine fits different games.

#### Acceptance Criteria
1. WHEN a lock requires an item and the player interacts with it while carrying that item THEN the system SHALL unlock it. The item SHALL be kept unless the level data says it is consumed.
2. WHEN a lock requires a numeric code and the player enters the right code THEN the system SHALL unlock it. The code may have any number of digits.
3. WHEN a lock requires a multiple-choice question (four options, exactly one correct) and the player picks the right answer THEN the system SHALL unlock it.
4. WHEN the player gives a wrong code or answer THEN the system SHALL keep the lock closed, show a wrong-answer message from the level data (with an optional speaker name), and for questions show the hint. The player SHALL be able to retry without limit.
5. WHEN the player interacts with a locked door without meeting its requirement THEN the system SHALL show the lock's locked message from the level data (with an optional speaker name).
6. The system SHALL never relock something that has been unlocked.
7. The system SHALL allow a door to reveal an alcove inside the same room (for example a vault or cabinet) with objects behind it.

### Requirement 6: Room transitions
**User Story:** As a player, I want to move between rooms, so that the game feels like one connected place.

#### Acceptance Criteria
1. WHEN the player steps on an unlocked exit THEN the system SHALL load the target room and place the player at its entry tile.
2. WHEN the exit is locked THEN the system SHALL keep the player in the current room.
3. WHEN the player returns to a room THEN the system SHALL keep the changes made earlier (items taken, locks opened).

### Requirement 7: Win condition and progress
**User Story:** As a player, I want a clear goal and a satisfying end, so that I know I have finished.

#### Acceptance Criteria
1. WHEN the player steps through an exit marked as the win exit THEN the system SHALL show the win screen with the win text lines from the manifest, moves taken and time spent.
2. WHEN the player chooses restart, from the pause menu (Esc) or the win screen, THEN the system SHALL reset all state, including flags, to the start of the game.
3. The system SHALL keep the whole game state in one serialisable object.

### Requirement 8: Keyboard-only play and narration
**User Story:** As a player who uses a keyboard or screen reader, I want to play without a mouse, so that the game is accessible.

#### Acceptance Criteria
1. The system SHALL allow every action (move, interact, inventory, pause menu, enter codes, answer questions) using the keyboard alone.
2. WHEN a game event happens (pickup, unlock, room change, wrong answer) THEN the system SHALL announce it in an `aria-live` region.
3. WHEN `prefers-reduced-motion` is set THEN the system SHALL disable glitch, shake and particle effects.

### Requirement 9: Theming through tokens
**User Story:** As an app builder, I want to change the look using a theme file, so that two different apps can share one engine.

#### Acceptance Criteria
1. WHEN an app provides a `theme.json` THEN the system SHALL apply its colours as CSS variables to the game and UI.
2. WHEN a theme value is missing THEN the system SHALL fall back to the default cyber-haunt value.
3. The system SHALL contain no app-specific content (rooms, story text or app theme values) inside the engine package, apart from the default theme.

### Requirement 10: Flags and conditional text
**User Story:** As a game author, I want text to change as the player progresses, so that notes, terminals and ghosts can tell a story without new engine code.

#### Acceptance Criteria
1. WHEN an interaction, or a text variant that is being shown, defines flags to set THEN the system SHALL add those flags to the game state, and they SHALL persist until restart.
2. WHEN a note, terminal, ghost, door message or HUD objective defines text variants THEN the system SHALL check them from top to bottom and use the first whose conditions all hold.
3. The system SHALL support these conditions: a flag is set, a flag is not set, an item is carried, a lock is unlocked.
4. WHEN no variant matches THEN the system SHALL use the final default variant. Every list of variants SHALL end with a default.
5. WHEN a note or terminal changes text because of a flag THEN the system SHALL show the new text the next time it is read, with no other change to the object.
6. The system SHALL never use a flag, or any text variant, to decide whether a lock opens.
7. WHEN a game is validated THEN the system SHALL report any flag that is read but never set, and any list of variants without a default.

### Requirement 11: Intro, entry text and HUD objective
**User Story:** As a player, I want a clear start and a visible goal, so that I always know what to do next.

#### Acceptance Criteria
1. WHEN a new game starts THEN the system SHALL show the intro lines from the manifest in the dialog box.
2. WHEN the player enters a room for the first time and the room defines entry text THEN the system SHALL show it once.
3. The system SHALL show the current objective in the HUD at all times, chosen with the text-variant rules in Requirement 10.

## Properties to test with property-based testing
- Any sequence of random moves keeps the player on a walkable tile inside the grid, never on an object.
- Removing or blocking the source of any required item, code or answer makes the validator reject the game.
- Picking up and using items never makes the inventory negative or creates duplicate items.
- Unlocked locks stay unlocked after any sequence of actions.
- Saving state to JSON and loading it back gives the same state.
- Setting or clearing any combination of flags never changes whether a lock can be opened.
- Every list of text variants returns some text for any combination of flags, items and unlocked locks.