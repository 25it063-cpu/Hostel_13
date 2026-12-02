# Implementation Plan: Engine Story

## Overview

Implementation is in TypeScript, in `packages/wraith-engine` and `apps/hostel-13`, with Vitest and fast-check. The existing types, the level schema and the existing `validateLevel` are reused. There is no second validator and no demo level file. Tests build small inline levels. Each task below contains its implementation and its tests. Only Properties 1 and 2 are property tests. Every other test is an example test.

## Tasks

- [x] 1. Conditional text selection and flags
  - [x] 1.1 Add `variants.ts` and wire it into note, terminal and ghost conversations
    - Create `packages/wraith-engine/src/variants.ts` with `matches`, `selectVariant` and `applySetFlags`. `matches` supports flag set, flag unset, item carried and lock unlocked. Empty conditions always match. `applySetFlags` adds flags idempotently.
    - Export these from `index.ts`.
    - In `interaction.ts`, call `selectVariant` once when a note, terminal or ghost conversation starts. Store the chosen `lines` and `setFlags` in `session.dialog` and apply `setFlags` at that moment. Make `advance_dialog` read only the stored lines.
    - An empty variant list gives empty text and never throws. Do not change `locks.ts` or add any flag-based lock requirement.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

  - [x] 1.2 Write property test for variant selection
    - **Property 2: Variant lists always yield text**
    - For any valid variant list (the last variant is the default) and any state, `selectVariant` returns a variant.
    - **Validates: Requirements 10.4**

  - [x] 1.3 Write property test for flags and locks
    - **Property 1: Flags never change lock outcomes**
    - For any flag set F and lock L, whether L opens is the same with or without F.
    - **Validates: Requirements 10.6**

  - [x] 1.4 Write example tests for conditional text and flags
    - First match wins in top-to-bottom order, and the default is used when nothing else matches.
    - Text changes on the next conversation after a flag change. `advance_dialog` does not re-select after a mid-conversation flag change.
    - Flags persist until `restart()`, and `save()` and `restore()` roundtrip flags.
    - _Requirements: 10.1, 10.2, 10.4, 10.5_

- [ ] 2. Intro lines, entry text and HUD objective
  - [ ] 2.1 Add `start()`, intro lines, room entry text and HUD objective to the engine
    - In `engine.ts`, add `EngineWorld.start()`. It builds one conversation in `session.dialog` from `level.introLines` followed by the start room's `Room.entryText` (first visit), so that `advance_dialog` (E) steps through the lines one at a time. Emit each line as a `dialog_text` event (with `lineIndex` and `lineCount`). No intro lines and no entry text means no conversation.
    - In `transition.ts`, show `Room.entryText` once, on the first visit only, using `visitedRooms`. Store it in `session.dialog` as a conversation, so `advance_dialog` (E) steps through it line by line.
    - Recompute the HUD text with `selectVariant(level.hudObjectives, state)` and emit it on `state_changed`. Use empty text when `hudObjectives` is absent.
    - In `apps/hostel-13/src/main.ts`, call `start()` after subscribing to the event bus.
    - `restart()` and `restore()` reset `session` and the finished flag. `restart()` then calls `start()` again.
    - _Requirements: 11.1, 11.2, 11.3_

  - [ ] 2.2 Write example tests for intro, entry text and HUD
    - Intro lines are emitted by `start()` and after `restart()`, before any input. None are emitted when `introLines` is absent.
    - Entry text is shown once per room visit history.
    - HUD objective updates as flags, items and locks change, and is empty when absent.
    - _Requirements: 11.1, 11.2, 11.3_

- [ ] 3. Win condition, restart and win screen
  - [ ] 3.1 Add the `win_screen` event, the finished state and the app-side timer
    - Add `{ type: "win_screen"; lines: string[]; moves: number }` to `WraithEvent` in `events.ts`. This is the only type change.
    - In `transition.ts` and `engine.ts`, emit `win_screen` with `level.winTextLines ?? []` and `state.moveCounter` when the new tile holds a door with `winExit: true`. Do not emit `room_changed`. Set a finished flag that is not part of `GameState`. While it is set, `move` and `interact` emit nothing and leave state unchanged. `restart()` clears it.
    - Check that `restart()` rebuilds flags, inventory, locks, `visitedRooms` and `moveCounter` from `frozenInitial`, and that `moveCounter` increments on `move_completed`.
    - In `apps/hostel-13` (`main.ts` and `ui.ts`), start an app clock when a game starts or restarts. Show win text, moves and elapsed time on the win screen. The win screen restarts with the Enter key. The Esc pause menu is out of scope for this spec. The elapsed time is not engine state and is not saved.
    - _Requirements: 7.1, 7.2, 7.3_

  - [ ] 3.2 Write example tests for win and restart
    - A win exit emits `win_screen` and no `room_changed`. The event has no time field.
    - After `win_screen`, `move` and `interact` emit nothing and leave state unchanged until `restart()`.
    - `restart()` resets flags, inventory, locks, `visitedRooms` and `moveCounter`. `save()` and `restore()` roundtrip flags, `visitedRooms` and `moveCounter`.
    - Add a UI test in `apps/hostel-13/src/ui.test.ts` that the win screen shows the win text, moves and time, and that Enter restarts.
    - _Requirements: 7.1, 7.2, 7.3_

- [ ] 4. Validator extensions
  - [ ] 4.1 Extend `validateLevel` in `validator.ts`
    - Add a reachability search (BFS) over rooms that tracks items, codes and answers, up to a `winExit` door. Objects behind a locked alcove door count as reachable only after that door's lock is satisfied. An item lock needs its required item reachable first. Optional rooms may be completed in any order.
    - Report a code or question lock that declares no `answerSourceIds`, or whose sources are not reachable before the lock.
    - Report any flag that is read in a condition but never set by a `setFlags`. Report any variant list whose last variant has conditions. Report any condition that names an item, lock or object id that does not exist.
    - Keep the existing word-count warnings (dialogue lines of 20 or more words, notes and terminals of 40 or more words). Do not re-add them.
    - Use the existing findings mechanism and severities. Do not create a second validator.
    - _Requirements: 1.4, 1.5, 10.7_

  - [ ] 4.2 Write example tests for the validator
    - Accepts a solvable inline level, including optional rooms completed in either order.
    - Rejects a level when the source of a required item, code or answer is removed or unreachable, and when a lock declares no sources.
    - Reports a flag that is read but never set, a variant list without a default, and a condition naming a nonexistent item, lock or object id.
    - Warns on over-long dialogue lines and over-long notes or terminals.
    - _Requirements: 1.4, 1.5, 10.7_

- [ ] 5. Level validation script
  - [ ] 5.1 Update `scripts/validate-levels.js` and wire up `npm run validate-levels`
    - Make the script run the extended `validateLevel` on every real level, print each finding, and exit non-zero if any finding has severity error. Warnings do not fail the run.
    - Check that the root `package.json` has the `validate-levels` script. Add it if it is missing.
    - Run the script on `apps/hostel-13/src/levels/hostel-13.json`. Fix script problems only. Report level content errors to the user instead of editing the level.
    - _Requirements: 1.4_

  - [ ] 5.2 Write an example test for the script's exit behaviour
    - Test that an invalid inline level gives a non-zero exit code and a valid one gives zero.
    - _Requirements: 1.4_

## Notes

- Only Properties 1 and 2 are property tests. The win-exit precedence, the ignore-input-after-win rule and restart are example tests.
- Flags only choose which text is shown. They never decide whether a lock opens.
- Before finishing, run the full test suite and `npm run validate-levels`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "4.1"] },
    { "id": 4, "tasks": ["4.2", "5.1"] },
    { "id": 5, "tasks": ["5.2"] }
  ]
}
```
