# Design Document: Engine Story

## Overview

Extends Wraith Engine with conditional text, story flags, HUD objectives, win progression and deeper validation. The engine-puzzles shortcut "always show the last variant" is replaced by condition-based selection: first matching variant top to bottom, the last variant is the default. Level schema is unchanged. The engine has no clock: no `Date.now`, no `startedAt`, no `elapsedMs`.

## Data Models

Existing vs added types, checked against types.ts and state.ts:

| Item | Status |
|---|---|
| `GameState.flags: string[]` | Already exists (required), initialised `[]` in `createInitialState` |
| `GameState.visitedRooms: string[]` | Already exists (required), initialised with the start room |
| `GameState.moveCounter: number` | Already exists (required), initialised `0`. Not added, not made optional |
| `Condition`, `TextVariant.setFlags`, `DoorObject.winExit`, `Room.entryText`, `Level.winTextLines`, `Level.hudObjectives` | Already exist (optional) |
| `WraithEvent` member `win_screen` | **Added** (the only type change) |
| `EngineWorld.start()` | **Added** (method, emits intro lines) |
| `InteractionSession.dialog` stored variant data (`lines`, `setFlags`) | **Added**. The session is not part of GameState |

`save()` returns a deep clone of GameState and `restore()` loads it, so flags, visitedRooms and moveCounter are saved and restored with no code change to those fields. `restart()` rebuilds from `frozenInitial`, which resets all three. `moveCounter` counts completed moves and is incremented on `move_completed`.

## Architecture

```mermaid
graph TD
    App --> Engine
    Engine --> Variants["variants.ts: selectVariant, applySetFlags"]
    Engine --> Session["InteractionSession (not serialised)"]
    Engine --> Validator["validateLevel (extended)"]
    App --> Clock["App clock (time spent)"]
```

After `win_screen` the engine sets a finished flag (not in GameState) and ignores `move` and `interact` until `restart()` clears it.

Room transition order: new tile holds a door with `winExit: true` → emit `win_screen`, no `room_changed`. Otherwise transition as today. Room entry text is shown after transition when `firstVisit`.

## Components and Interfaces

```ts
function matches(c: Condition, s: GameState): boolean;               // flag set/unset, item carried, lock unlocked
function selectVariant(v: TextVariant[], s: GameState): TextVariant | undefined; // first match; empty conditions always match
function applySetFlags(v: TextVariant, s: GameState): void;          // idempotent add to state.flags
// events.ts / types.ts
| { type: "win_screen"; lines: string[]; moves: number }
```

**Callers of variant selection:** notes, terminals, ghosts, HUD objectives, room entry text. Door messages are plain text and never use variants.

**Selection once per conversation.** `selectVariant` runs when a note, terminal or ghost conversation starts. The chosen variant's lines and `setFlags` are stored in `session.dialog`, and `setFlags` are applied at that moment. `advance_dialog` reads only the stored lines and never re-selects, so a flag set by line 1 cannot change line 2. The next conversation start selects again.

**HUD.** Recomputed with `selectVariant(level.hudObjectives, state)` and emitted on `state_changed`; empty text when absent.

**Intro lines.** The engine world built by `createEngineWorld` (engine.ts) emits `level.introLines` as `dialog_text` events (`objectId: "intro"`, `lineIndex`/`lineCount` set, lines advanced with `advance_dialog`) before any input is processed. It does this in `restart()` after the state rebuild, and for a new game through an added `start()` method that the app calls after subscribing to the bus (events emitted inside `createEngineWorld` would have no listeners). No `introLines` means no event. `start()` is the second addition to the engine API, alongside `win_screen`.

**Win.** `win_screen` carries `level.winTextLines ?? []` and `state.moveCounter`. Time spent is measured by the app with its own clock, started when a game starts or restarts. It is not engine state and is not saved.

## Validator extensions (`validateLevel` in validator.ts; no second validator)

- Win reachable: BFS over rooms, tracking items, codes and answers, to a `winExit` door. Objects behind a locked alcove door are reachable only after that door's lock is satisfied, and an item lock needs its required item reachable first.
- Every code/question lock declares `answerSourceIds` reachable before the lock.
- Flags read in conditions but never set by any `setFlags`: error.
- Variant list with no default (last variant has conditions): error.
- A condition naming an item, lock or object id that does not exist: error.
- Warnings: dialogue lines of 20 words or more, notes/terminals of 40 words or more.
- `scripts/validate-levels.js` checks the real levels and exits non-zero on any error finding.

## Correctness Properties

### Property 1: Flags never change lock outcomes

*For any* flag set F and lock L, whether L opens is identical with or without F.

**Validates: Requirements 10.6**

### Property 2: Variant lists always yield text

*For any* valid variant list (ends with default) and any state, `selectVariant` returns a variant.

**Validates: Requirements 10.4**

Win-exit precedence and restart reset are example tests, not properties.

## Testing Strategy

Vitest and fast-check. Tests build small inline levels; there is no demo level file. Only Properties 1 and 2 are property tests. Example tests (not property tests):
- Win exit emits `win_screen` and no `room_changed` (7.1).
- `restart()` resets flags, inventory, locks, visitedRooms and moveCounter (7.2).
- Save/restore roundtrips flags, visitedRooms and moveCounter.
- First-match order and default fallback; text changes on the next conversation after a flag change (10.5).
- `advance_dialog` does not re-select after a mid-conversation flag change.
- Entry text shown once; HUD updates; `win_screen` has no time field.
- Intro lines are emitted by `start()` and after `restart()`, before any input; none when `introLines` is absent.
- After `win_screen`, `move` and `interact` actions emit nothing and leave state unchanged until `restart()` (example test, not a property test).
- Validator accepts and rejects cases, including a nonexistent item, lock or object id in a condition.

## Error Handling

Validator findings use severity error or warning. At runtime, missing `hudObjectives` or an empty variant list gives empty text and never throws.
