# Requirements Document

## Introduction

This specification extends Wraith Engine with conditional text, story flags, objectives, level validation and win progression.

It builds on engine-world and engine-puzzles. It extends the existing Validator from engine-world and must not create a second validator. It reuses the existing level schema and its optional fields.

It completes the engine's data-driven storytelling system without allowing story state to interfere with puzzle progression.

## Glossary

- **Wraith_Engine**: The game engine this specification extends.
- **Validator**: The existing level validator from engine-world, extended by this specification.
- **Game_State**: The single serialisable object holding all game state, including flags, inventory, lock states, visited rooms and the move counter.
- **Flag**: A named story marker stored in the Game_State. Flags only choose which text is shown.
- **Text_Variant**: A conditional text entry with conditions. Variants are checked top to bottom, and the first whose conditions all hold is used.
- **Default_Variant**: The final Text_Variant in a list, which has no conditions and is used when no other variant matches.
- **Win_Exit**: An exit marked in level data that ends the game with the win screen.
- **Objective**: The text shown in the HUD describing the player's current goal, chosen with Text_Variant rules.
- **Answer_Source**: A note, terminal or ghost declared in level data as the origin of a code or answer.
- **Visited_Room_Record**: The engine-world record of rooms the player has entered.

## Requirements

### Requirement 1: Level validation extensions

**User Story:** As a game author, I want impossible or sloppy levels caught before play, so that every level I ship can be finished.

#### Acceptance Criteria

1. WHEN a level is validated THEN the system SHALL check, with a reachability search over all rooms, that the win exit can be reached from the start. In the search, an item is available once its object is reachable, and a code or answer is available once the notes, terminals or ghosts it declares as its sources have been reached.
2. The check SHALL accept optional rooms completed in any order.
3. Every code and question lock SHALL declare its answer sources in level data. WHEN a lock declares none, or its sources cannot be reached before the lock, THEN validation SHALL report it.
4. WHEN a level is validated THEN the system SHALL warn if any dialogue line has 20 or more words, or any note or terminal text has 40 or more words.
5. WHEN `npm run validate-levels` runs THEN the system SHALL report every invalid level and exit with a failure code if any exist.
6. The system SHALL report new findings through the same mechanism as the existing Validator.

### Requirement 7: Win condition and progress

**User Story:** As a player, I want a clear goal and a satisfying end, so that I know I have finished.

#### Acceptance Criteria

1. WHEN the player steps through an exit marked as the win exit THEN the system SHALL show the win screen with the win text lines from the level file, moves taken and time spent.
2. WHEN the player chooses restart, from the pause menu (Esc) or the win screen, THEN the system SHALL rebuild all state from the original level data, including flags, inventory, lock states, visited rooms and the move counter.
3. The system SHALL keep the whole game state in one serialisable object.

### Requirement 10: Flags and conditional text

**User Story:** As a game author, I want text to change as the player progresses, so that notes, terminals and ghosts can tell a story without new engine code.

#### Acceptance Criteria

1. WHEN an interaction, or a text variant that is being shown, defines flags to set THEN the system SHALL add those flags to the game state, and they SHALL persist until restart.
2. WHEN a note, terminal, ghost, or HUD objective defines text variants THEN the system SHALL check them from top to bottom and use the first whose conditions all hold.
3. The system SHALL support these conditions: a flag is set, a flag is not set, an item is carried, a lock is unlocked.
4. WHEN no variant matches THEN the system SHALL use the final default variant. Every list of variants SHALL end with a default.
5. WHEN a note or terminal changes text because of a flag THEN the system SHALL show the new text the next time it is read, with no other change to the object.
6. The system SHALL never use a flag, or any text variant, to decide whether a lock opens.
7. WHEN a level is validated THEN the system SHALL report any flag that is read but never set, and any list of variants without a default.
8. Flags SHALL be part of the Game_State, and SHALL be saved, restored and reset on restart with it.

### Requirement 11: Intro, entry text and HUD objective

**User Story:** As a player, I want a clear start and a visible goal, so that I always know what to do next.

#### Acceptance Criteria

1. WHEN a new game starts THEN the system SHALL show the intro lines from the level file in the dialog box.
2. WHEN the player enters a room for the first time and the room defines entry text THEN the system SHALL show it once, using the visited-room record from engine-world.
3. The system SHALL show the current objective in the HUD at all times, chosen with the text-variant rules in Requirement 10.

## Demo requirements

Create a small demo level that demonstrates:

- A ghost whose dialogue changes after a note is read.
- A note that changes its displayed text after a terminal is read.
- An objective that changes based on game progress.
- A win exit with three lines of win text.
- A restart that resets all story flags.
- A code or question lock whose answer source is declared, so the solvability check has something to verify.

## Testing requirements

Use Vitest and fast-check.

Include tests for:

- Flags persisting until restart.
- Flags resetting on restart.
- Conditional text selecting the first matching variant.
- Default text being selected when no other variant matches.
- Missing defaults being reported by validation.
- Flags read but never set being reported by validation.
- Text changing on the next interaction after a flag is set.
- Story flags never affecting lock outcomes.
- Entry text appearing only once per room visit history.
- HUD objectives updating correctly.
- Win screen displaying win text, moves and time.
- The validator rejecting a level when the source of a required item, code or answer is removed or unreachable.
- The validator accepting optional rooms completed in either order.

## Critical progression rule

Flags only choose which text is shown.

They must never determine whether a lock opens or whether a required item is available.

All progression must depend exclusively on items, numeric codes and multiple-choice answers.

## Restrictions

- Do not hardcode Hostel 13 story content into the engine.
- Do not add unrelated mechanics.
- Do not change the existing level schema unnecessarily. Use its optional fields.
- Do not write a second validator. Extend the existing one.
- Do not introduce flags as lock requirements.