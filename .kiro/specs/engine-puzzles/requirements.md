# Requirements Document

## Introduction

This specification extends Wraith Engine with object interactions, inventory, locks and keyboard-accessible puzzle interfaces.

It builds on the engine-world spec (level loading, movement, room transitions and serialisable state). Reuse its level schema and its terms. Do not redefine them. Where the schema already has optional fields for locks, implement the behaviour for those fields and do not rename them.

The engine must remain data-driven. Puzzle content belongs in level JSON, not hardcoded engine logic.

## Glossary

Terms from engine-world (reused, not redefined):

- **Level**: one JSON file holding all rooms.
- **Exit**: a door that connects to another room by naming a target room and an entry point.
- **Solid_Object**: an object that blocks movement. Every object is solid except an unlocked door (an exit, or a door that opens an alcove inside the same room).
- **Walkable_Tile**: a tile inside the grid that is not a wall and not occupied by a solid object.

New terms for this spec:

- **Wraith_Engine**: the TypeScript game engine package providing world, puzzle and story systems to game apps.
- **Inventory**: the list of item ids the Player currently carries, stored in the Game_State.
- **Lock**: the restriction attached to a door, defined in level JSON as an item, code or question lock.
- **Game_State**: the single serialisable object defined in the engine-world spec, extended in this spec with inventory contents and lock states.
- **Player**: the player-controlled entity that occupies exactly one tile of one room and has a facing direction.
- **Dialog_Box**: the on-screen area that shows interaction text, with an optional speaker name.
- **Live_Region**: the aria-live region that announces important events to screen readers.

## Requirements

### Requirement 3: Interaction with objects

**User Story:** As a player, I want to interact with objects I find, so that I can solve puzzles.

#### Acceptance Criteria

1. WHEN the player presses E while facing an interactable object on the adjacent tile THEN the system SHALL trigger that object's interaction.
2. WHEN nothing interactable is in front of the player THEN the system SHALL do nothing.
3. WHEN an interaction produces text THEN the system SHALL show it in the dialog box and announce it in the live region.
4. The system SHALL support exactly these object types: item, door, terminal, note and ghost.
5. WHEN the player reads a note or terminal THEN the system SHALL show its text and leave it in place, so it can be read again at any time.
6. WHEN a ghost speaks a multi-line conversation THEN the system SHALL show the lines in order, advancing one line per press of E.
7. The system SHALL allow the same ghost character to appear in several rooms, each with its own dialogue.
8. Ghosts SHALL be stationary. They never move, chase or cause harm. Like every object they are solid, so authors place them off the walking path.

### Requirement 4: Inventory

**User Story:** As a player, I want to carry items, so that I can use them on locks later.

#### Acceptance Criteria

1. WHEN the player interacts with an item THEN the system SHALL add it to the inventory and remove it from the room.
2. WHEN the player opens inventory using I THEN the system SHALL list all carried items with names and short descriptions.
3. The system SHALL never allow the same item to exist twice (once in a room and once in inventory, or twice in inventory).
4. The system SHALL never allow the inventory count to go below zero.
5. The inventory contents SHALL be part of the Game_State, and SHALL be saved, restored and reset on restart with it.

### Requirement 5: Locks and unlocking

**User Story:** As a game author, I want different kinds of locks, so that puzzles stay varied and reusable.

#### Acceptance Criteria

1. WHEN a lock requires an item and the player interacts with it while carrying that item THEN the system SHALL unlock it. The item SHALL be kept unless level data says it is consumed.
2. WHEN a lock requires a numeric code and the player enters the correct code THEN the system SHALL unlock it. The code may have any number of digits.
3. WHEN a lock requires a multiple-choice question with four options and exactly one correct answer THEN the system SHALL unlock it when the player picks the correct answer.
4. WHEN the player gives a wrong code or answer THEN the system SHALL keep the lock closed, show the wrong-answer message from level data (with an optional speaker name), and for questions show the hint. The player SHALL be able to retry without limit.
5. WHEN the player interacts with a locked door (an exit or an alcove door) without meeting its requirement THEN the system SHALL show the lock's locked message from level data (with an optional speaker name). Walking into a locked door only blocks movement, as defined in engine-world.
6. The system SHALL never relock something that has been unlocked.
7. The system SHALL allow a door to reveal an alcove inside the same room, with objects behind it. WHEN such a door is unlocked THEN it SHALL stop being solid, so the player can walk into the alcove.
8. Every lock state SHALL be part of the Game_State, and SHALL be saved, restored and reset on restart with it.

### Requirement 8: Keyboard-only puzzle interfaces

**User Story:** As a player, I want to solve every puzzle using a keyboard, so that mouse input is never required.

#### Acceptance Criteria

1. The dialog box SHALL support advancing through multi-line conversations using the keyboard.
2. The inventory overlay SHALL be keyboard-accessible.
3. The numeric keypad SHALL accept digits and Enter through keyboard input.
4. The multiple-choice quiz SHALL support arrow-key navigation or number keys 1 to 4, followed by Enter.
5. The currently selected quiz option SHALL be visually identifiable.
6. All puzzle interactions SHALL be usable without a mouse.
7. Important puzzle events SHALL be announced through the aria-live region.

## Interface requirements

The engine SHALL provide:

- Dialog box with optional speaker name.
- Inventory overlay with item names and descriptions.
- Numeric code keypad.
- Four-option multiple-choice quiz.
- Clear locked, unlocked, correct and incorrect feedback.
- An aria-live region for important events.

## Testing requirements

Use Vitest and fast-check.

Include tests for:

- Item pickup and removal.
- Inventory uniqueness.
- Inventory count never becoming negative.
- Item locks with required and missing items.
- Numeric code locks with correct and incorrect codes.
- Multiple-choice locks with correct and incorrect answers.
- Unlimited retry behaviour.
- Unlocked locks remaining unlocked.
- An alcove door becoming walkable after it is unlocked.
- Inventory and lock states surviving a save and restore, and resetting on restart.
- Keyboard navigation and selection logic.

## Restrictions

- Do not add combat, timers, crafting or unrelated mechanics.
- Do not hardcode Hostel 13 story content into the engine.
- Do not consume required items unless level data explicitly says so.
- Do not use story flags to decide whether a lock opens.
- Do not implement flags or conditional text. They belong to the engine-story spec.
- Do not change the level schema except through the optional fields defined in engine-world.
- Do not introduce mouse-only interactions.

## Technical constraints (schema reuse)

- Reuse the existing types in `packages/wraith-engine/src/types.ts`; do not change the schema.
- Locks live on `DoorObject.lock`.
- Unlocked doors are tracked in `roomStates[roomId].unlockedObjectIds`.
- Picked-up items are tracked in `removedObjectIds`; inventory holds item ids.

## Instructions for later phases

- design.md must be under 100 lines.
- tasks.md must have 6 tasks or fewer, each combining implementation and tests.
- Property tests ONLY for two properties: "unlocked locks stay unlocked" and "inventory never negative or duplicated".
- The last task must wire interaction, dialog, inventory, keypad and quiz into `apps/hostel-13`.
