# Implementation Plan: Engine Puzzles

## Overview

Implement Stage 2 of the Wraith Engine: object interaction, inventory, three lock kinds, ghost/note/terminal dialogue, and the app-side puzzle interfaces in `apps/hostel-13`. All engine code stays pure and data-driven in `packages/wraith-engine` (reuse `types.ts`, only additive union members); the app owns every DOM element. Each task delivers implementation and tests together.

## Tasks

- [x] 1. Interaction and inventory with tests
  - Implement `packages/wraith-engine/src/interaction.ts`: `getFacingTarget(level, state)` returns the object on the adjacent tile in `player.facing` (or null); `interact(level, state, session)` dispatches by object type; no target → no event, no state change (Requirement 3.2).
  - Implement `packages/wraith-engine/src/inventory.ts`: `pickup(state, roomId, itemId)` adds the id to `state.inventory` and to `roomStates[roomId].removedObjectIds` (exactly once, no duplicates, count never negative); `hasItem`; `removeItem` (only for consumed locks); `listInventory(level, state)` deriving names and short descriptions.
  - Unit tests: item picked up and removed from room (Requirement 4.1); inventory list derivation (Requirement 4.2); same item never in room and inventory (Requirement 4.3); re-interacting with a picked-up item is a no-op.
  - `_Requirements: 3.1, 3.2, 4.1, 4.2, 4.3, 4.4, 4.5_`

- [x] 2. Locks with tests
  - Implement `packages/wraith-engine/src/locks.ts`: `checkItemLock` (unlocks when the player carries the required item; if `lock.consumed`, remove the item; missing item → locked message with optional speaker), `tryCode` (string compare, any length; wrong → wrongMessage, unlimited retries), `tryAnswer` (index check against the correct option; wrong → wrongMessage + hint), and `isUnlocked(state, roomId, objectId)` reading `unlockedObjectIds`. Once an id enters `unlockedObjectIds` it is never removed and nothing relocks (Requirement 5.6).
  - Do NOT duplicate door-solidity logic in `locks.ts` — reuse the EXISTING door solidity check in `packages/wraith-engine/src/movement.ts`; after an unlock the existing check must already let the player walk through (including alcove doors with no `targetRoom`).
  - Unit tests: item lock with and without the item, consumed true and false (Requirement 5.1); code lock correct/incorrect with multi-length codes (Requirement 5.2); question lock correct/incorrect with four options, hint on wrong, unlimited retries (Requirements 5.3, 5.4); locked message with speaker (Requirement 5.5); alcove door walkable after unlock via the existing movement check (Requirement 5.7); `submit_code`/`submit_answer` on non-locked or already-unlocked objects are no-ops.
  - `_Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_`

- [x] 3. Events, input actions, dialog session, state integration and property tests
  - Extend `packages/wraith-engine/src/types.ts` additively: new `InputAction` members `submit_code`, `submit_answer`, `advance_dialog` and new `WraithEvent` members `dialog_text`, `dialog_advanced`, `inventory_opened`, `item_picked_up`, `item_consumed`, `lock_prompt`, `lock_result`, `door_unlocked`, `alcove_opened`, exactly as listed in the design.
  - Update `engine.ts`: wire interaction, inventory and locks into `dispatch`; a non-serialised dialog session object held by the engine (ghost line index, active keypad/quiz target), reset by `restart()` and `restore()`; `save()`/`restore()` already deep-clone state so `inventory` and `unlockedObjectIds` persist (Requirement 5.8) and reset on restart.
  - Unit tests: interaction with an item emits `item_picked_up` and changes state; interacting with a locked code door emits `lock_prompt`; `submit_code` emits `lock_result` and on success `door_unlocked`; alcove door emits `alcove_opened`; save/restore preserves inventory and unlock states and restores the dialog session to reset; after `restart()`, `unlockedObjectIds` and inventory are empty everywhere; unknown/invalid actions are ignored without throwing.
  - Write property test — **Property 1: Unlocked locks stay unlocked** — driving the engine via `dispatch()` with real actions: for any valid level with locks and any sequence of random actions (interactions, wrong codes, wrong answers, moves only), `unlockedObjectIds` never shrinks, no wrong code or answer ever adds an id, and once present an id stays present. **Validates: Requirements 5.4, 5.6**
  - Write property test — **Property 2: Inventory never negative or duplicated** — driving the engine via `dispatch()` with real actions: for any valid level and any sequence of random actions, `inventory.length >= 0`, no duplicate ids, and no item both in inventory and still placed in its room. **Validates: Requirements 4.1, 4.3, 4.4**
  - `_Requirements: 3.1, 3.3, 4.1, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4, 5.6, 5.8_`
  - Use less no of credits 

- [x] 4. Ghost dialogue, notes and terminals with tests
  - In `interaction.ts`: notes and terminals emit `dialog_text` with the LAST variant (the default, condition-less one) — the first variants of Byte and the fridge have conditions, so until engine-story (Stage 3) adds conditional text, always select the last variant — and are never removed, readable repeatedly (Requirement 3.5); ghosts are solid, stationary, never change state (Requirement 3.8); multi-line ghost dialogue advances one line per `interact`, emitting `dialog_text` with `lineIndex`/`lineCount`, then `dialog_advanced` (Requirement 3.6); dialogue is per ghost object so the same `characterId` can appear in several rooms with its own `variants` (Requirement 3.7). Ghost dialogue also uses the last variant of its `variants` list.
  - Unit tests: note read twice yields the same event and the object stays; ghost three-line conversation advances in order over four presses (last press closes); same character id in two rooms shows different dialogue; ghosts never move and never appear in `removedObjectIds` or `unlockedObjectIds`.
  - `_Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_`
  - Use less No of credits lesser than 2

- [x] 5. App dialog, inventory overlay, aria-live, shapes and level loading
  - In `apps/hostel-13/src/renderer.ts` and `main.ts`: add a dialog box with optional speaker name; an inventory overlay (I to open, keyboard-accessible, lists names and descriptions) that emits `inventory_opened` behaviour through the app state; an aria-live region announcing `item_picked_up`, `lock_result`, `door_unlocked`, `alcove_opened` and dialog text; movement keys are ignored while any overlay (dialog, inventory) is open; advancing dialog at the last line closes the box. No mouse-only interactions anywhere.
  - Shape drawing in `renderer.ts` for ghosts, items and terminals so the new object types are visible in-game.
  - Switch `main.ts` to load `apps/hostel-13/src/levels/hostel-13.json` instead of the demo level fixture. Do NOT edit the level JSON in this task.
  - `_Requirements: 3.1, 3.3, 4.2, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_`
  - Use less No of credits lesser than 2

- [x] 6. App keypad and quiz with keyboard helper tests
  - In `apps/hostel-13/src/renderer.ts` and `main.ts`: a numeric keypad accepting digits and Enter (rejects non-digits) that dispatches `submit_code`; a four-option multiple-choice quiz with arrow-key or 1–4 selection, Enter to submit, and a visually identifiable selected option, dispatching `submit_answer`; movement keys are ignored while the keypad or quiz is open; quiz selection clamps to 0..3.
  - Write unit tests for the pure keyboard helpers (quiz index arithmetic, keypad buffer append/backspace/submit) placed in the app's testable modules; app DOM wiring verified by these helpers plus the engine tests from tasks 1–4.
  - `_Requirements: 8.2, 8.3, 8.4, 8.6, 8.7_`

## Notes

- Only two property tests exist, both specified in the design: Property 1 (unlocked locks stay unlocked, Requirements 5.4/5.6) and Property 2 (inventory never negative or duplicated, Requirements 4.1/4.3/4.4). Both live in task 3, after the engine dispatch wiring, so they drive the engine via `dispatch()` with real actions. Property 1's random actions are interactions, wrong codes, wrong answers and moves only (no save/restore). Everything else is example/unit tests.
- Door solidity stays in `movement.ts` (existing logic, reused); `locks.ts` only contains `checkItemLock`, `tryCode`, `tryAnswer` and `isUnlocked`.
- The dialog line index lives in a non-serialised session object reset by `restart()` and `restore()`; it is never part of `GameState`.
- Lock states live in `roomStates[roomId].unlockedObjectIds`; pickups in `removedObjectIds`; inventory holds item ids. No schema fields are renamed or removed — only additive event/action union members.
- Notes, terminals and ghosts always use the LAST (default, condition-less) variant of their `variants` list until engine-story (Stage 3) adds conditional text.
- Engine code stays pure (no DOM); all rendering, overlays and the aria-live region live in `apps/hostel-13`.
- Use less No of credits lesser than 2

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6"] }
  ]
}
```
