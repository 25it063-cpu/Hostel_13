# Design Document: Engine Puzzles

## Overview

Engine_Puzzles is Stage 2 of Wraith Engine. It adds object interaction (E on the adjacent faced tile), the inventory, three lock kinds (item, code, question), alcove doors, and the events the host app needs to render dialog, inventory, keypad and quiz interfaces.

The engine stays pure and data-driven: all puzzle content comes from level JSON. The engine computes results and emits events; the app (apps/hostel-13) owns every DOM element. The existing schema in `packages/wraith-engine/src/types.ts` is reused unchanged.

## Architecture

```mermaid
graph TD
  A[App key handler] -->|InputAction| E[EngineWorld dispatch]
  E --> I[interaction.ts]
  I --> L[locks.ts] --> IN[inventory.ts]
  E -->|WraithEvent| R[App: dialog / inventory / keypad / quiz / aria-live]
  E --> S[GameState: inventory, roomStates]
```

| Module (engine, pure) | Responsibility |
|---|---|
| `interaction.ts` | `getFacingTarget(level, state)`, `interact(level, state, session)` — dispatch by object type; no-ops when no target |
| `inventory.ts` | `pickup()`, `hasItem()`, `removeItem()`, inventory list derivation (name + description) |
| `locks.ts` | `checkItemLock`, `tryCode`, `tryAnswer`, `isUnlocked`, door solidity check |
| `dialog session` (in `interaction.ts`) | Multi-line ghost dialogue index, held in a session object OUTSIDE GameState (not serialised; the engine keeps it). `restart()` and `restore()` reset it |

The app adds: dialog box with optional speaker, inventory overlay, numeric keypad, four-option quiz, aria-live region — all keyboard-driven, no mouse required. The app ignores movement keys while any overlay (dialog, inventory, keypad, quiz) is open.

## Components and Interfaces

### New InputActions

`InputAction` gains: `{ type: "submit_code"; objectId: string; code: string }`, `{ type: "submit_answer"; objectId: string; index: 0|1|2|3 }`, `{ type: "advance_dialog" }` (reuse `interact` for this). `open_inventory` (existing) toggles the overlay.

### New WraithEvents (events.ts, types.ts)

```
| { type: "dialog_text"; objectId: string; speaker?: string; text: string; lineIndex?: number; lineCount?: number }
| { type: "dialog_advanced"; objectId: string; lineIndex: number }
| { type: "inventory_opened" }
| { type: "item_picked_up"; itemId: string; name: string }
| { type: "item_consumed"; itemId: string }
| { type: "lock_prompt"; objectId: string; kind: "code" | "question"; prompt?: string; message?: string; speaker?: string; options?: [string,string,string,string] }
| { type: "lock_result"; objectId: string; unlocked: boolean; message: string; speaker?: string; hint?: string }
| { type: "door_unlocked"; objectId: string }
| { type: "alcove_opened"; objectId: string }
```

### Interaction rules

1. `interact` targets the adjacent tile in `player.facing`. Ghosts, items, terminals, notes and doors are interactable there.
2. Item: `pickup` → add id to `state.inventory`, add to `roomStates[roomId].removedObjectIds`, emit `item_picked_up`.
3. Door with lock: if unlocked id present → normal door handling (exit or walkable alcove). Else route by lock type:
   - item: `hasItem` → unlock; if `lock.consumed`, remove from inventory and emit `item_consumed`. Missing item → `lock_result` with locked message.
   - code: emit `lock_prompt` (carrying the lock's `message`/`speaker` so the app shows the locked message together with the keypad); `submit_code` compares strings (any length); wrong → `lock_result` unlocked:false + wrongMessage; retry unlimited.
   - question: emit `lock_prompt` with options and the locked message/speaker; `submit_answer` checks index; wrong → wrongMessage + hint.
4. Unlock: push id to `unlockedObjectIds`, emit `door_unlocked`; if no `targetRoom`, also emit `alcove_opened` and the tile stops being solid.
5. Note/terminal: emit `dialog_text` with variant text (engine-story will govern variants; until then use the default, condition-less variant). Never removed, readable repeatedly.
6. Ghost: `dialog_text` per line, `lineIndex`/`lineCount` set; each subsequent `interact` emits `dialog_advanced`. Ghosts are solid like every other object. They never move and never change state. Dialogue is per ghost object (same `characterId` may appear in several rooms, each with its own `variants`).
7. No interactable target → no event, no state change.
8. Walking into a locked door only blocks movement (engine-world rule, unchanged).

### State extensions (no schema change)

`GameState.inventory: string[]` already exists. Unlocks: `roomStates[roomId].unlockedObjectIds`. Pickups: `removedObjectIds`. Save/restore/restart already deep-clone the whole state, so inventory and lock states persist and reset automatically; `restore` validation unchanged. The dialog line index is NOT part of GameState; it lives in a session object the engine keeps outside the state, and `restart()` and `restore()` reset it.

## Data Models

No changes to `types.ts` beyond the new events and input actions above (additive union members, allowed by the schema-freeze rule: fields already exist; only event/action unions grow).
## Correctness Properties

PBT is deliberately limited to two properties; all other behaviour is example-tested.

### Property 1: Unlocked locks stay unlocked

*For any* valid level with locks and any sequence of random actions (interactions, wrong codes, wrong answers, moves, save/restore among game actions), once an object id is present in `unlockedObjectIds` it SHALL remain present after every subsequent action; and unlock is monotone: `unlockedObjectIds` never shrinks, and no wrong code or wrong answer SHALL ever add an id to it.

**Validates: Requirements 5.4, 5.6**

### Property 2: Inventory never negative or duplicated

*For any* valid level and any sequence of random actions, `state.inventory.length >= 0` always holds, no item id appears more than once in `inventory`, and no item id is simultaneously in `inventory` and absent from every `removedObjectIds` (i.e. an item in inventory is always removed from its room, and can never be picked up twice).

**Validates: Requirements 4.1, 4.3, 4.4**

## Error Handling

- Engine never throws on gameplay input; unknown/invalid actions are ignored (Requirement 6.3 style, inherited).
- `submit_code`/`submit_answer` for an object that is not a locked door, or already unlocked, are no-ops.
- `restore` keeps the existing `StateError` on unknown `currentRoomId`.
- App-side: keypad rejects non-digits; quiz selection clamps to 0..3; dialog advance at last line closes the box.

## Testing Strategy

Vitest + fast-check. Property tests run minimum 100 iterations, tagged `Feature: engine-puzzles, Property 1: unlocked locks stay unlocked` and `Property 2: inventory never negative or duplicated`.

Unit tests (examples): item pickup/removal; inventory list derivation; item lock with/without item, consumed true/false; code lock correct/incorrect, multi-length codes; question lock correct/incorrect with hint; unlimited retries; locked-message display data; alcove door walkable after unlock; ghosts stationary and re-readable dialogue; save/restore/restart of inventory and lock states; after restart, `unlockedObjectIds` and inventory are empty; keyboard navigation helpers (quiz index arithmetic, keypad buffer). App wiring (dialog, overlay, keypad, quiz, aria-live) is verified in the final integration task.
