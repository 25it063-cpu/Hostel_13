# Implementation Plan: Engine World

## Overview

Implement Stage 1 of the Wraith Engine TypeScript package (`packages/wraith-engine`): the level schema and loader, structural validator, movement and collision, room transitions, the serialisable `Game_State`, the input action and event surface, the demo level fixture, and a minimal canvas app in `apps/hostel-13` that renders the world and responds to keyboard input. Each task delivers implementation, unit tests and property tests together so no module is left orphaned.

## Tasks

- [x] 1. Define the level schema and shared types
  - Create `packages/wraith-engine/src/types.ts`: export the full type surface from the design (`Tile`, `Direction`, `InputAction`, `WraithEvent`, `Lock` union, `Condition`, `TextVariant`, `BaseObject`, the five object types, `LevelObject`, `EntryPoint`, `Room`, `Level`, `PlayerState`, `RoomState`, `GameState`, `SerializedState`, `LoadError`, `ValidationFinding`). Mark later-stage fields (`introLines`, `winTextLines`, `hudObjectives`, `entryText`, `lock`, `variants`, `setFlags`, `winExit`) as optional per Requirement 1.8.
  - Create `packages/wraith-engine/src/index.ts` stubs re-exporting every public type and the three API functions (`createEngineWorld`, `loadLevel`, `validateLevel`) that later tasks will implement.
  - `_Requirements: 1.5, 1.8_`

- [x] 2. Implement the Level_Loader with tests
  - Implement `packages/wraith-engine/src/loader.ts`: `loadLevel(json, fileName?)` parses JSON into a typed `Level` or throws a `LoadError` naming the file and the specific problem. Reject: invalid/empty JSON; missing, empty or mistyped required fields; unknown object types; duplicate object ids; unresolvable exit target room or entry point; not exactly one start room and start position. Accept and preserve all optional later-stage fields without acting on them.
  - Write unit tests: valid file parses; each invalid shape rejects with a named error; file with optional fields loads and preserves them.
  - Write property tests — **Property 1**: invalid levels are always rejected with a named error (Requirements 1.2, 1.3, 1.4, 1.6, 1.7). **Property 3**: valid levels round-trip through the loader (Requirements 1.1, 1.8).
  - `_Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8_`

- [x] 3. Implement the structural Validator with tests
  - Implement `packages/wraith-engine/src/validator.ts`: `validateLevel(level)` returns `ValidationFinding[]` after running every check without early exit. Checks: start position walkable; every object inside its room grid; exits and entry points inside grid and not on a wall; no two objects on the same tile; no object on the start position or any entry point; entry points not on exit tiles; entry point names unique per room; every room reachable from start (locked exits treated as passable). Include warning-level checks (dialogue ≥ 20 words, note/terminal text ≥ 40 words).
  - Write unit tests: each check fires when violated; unreachable rooms are named; a locked exit produces no false unreachable finding; all findings reported, not just the first.
  - Write property tests — **Property 2**: every out-of-bounds or colliding placement is reported (Requirements 2.1–2.4, 2.6). **Property 12**: unreachable rooms are reported by name (Requirement 2.5).
  - `_Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_`

- [x] 4. Implement game state, movement and room transitions with tests
  - Implement `packages/wraith-engine/src/state.ts`: `createInitialState(level)` builds starting `GameState`; `RoomState` entries created lazily; state exposed as `Readonly<GameState>`.
  - Implement `packages/wraith-engine/src/movement.ts`: `applyMove` checks grid bounds, walls and door solidity (a door is solid only when it has a lock not in `unlockedObjectIds`; no lock means walkable); blocked moves update facing but keep position and do not increment `moveCounter`; completed moves increment counter by exactly one; at most one tile per dispatch; stepping on an unlocked exit hands off to `RoomTransition`.
  - Implement `packages/wraith-engine/src/transition.ts`: `applyRoomTransition` resolves the exit's target room and named entry point, atomically sets current room, places player on the entry point, records visited state.
  - Write unit tests: blocked moves keep position and update facing; counter increments only on completed moves; locked exit keeps the player in the room; hub-room doors arrive at the correct entry point; per-room changes persist across revisits.
  - Write property tests — **Property 4**: movement keeps the player on a walkable tile (Requirements 3.1, 3.2, 3.4, 3.5). **Property 5**: facing always matches last pressed direction (Requirement 3.3). **Property 6**: move counter equals completed moves (Requirement 3.6). **Property 7**: at most one tile per dispatch (Requirement 3.7). **Property 10**: transition places player at the named entry point (Requirements 4.1, 4.2, 4.4). **Property 11**: per-room changes persist across revisits (Requirement 4.3).
  - `_Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2, 4.3, 4.4, 5.1, 5.4, 5.5_`
  - use less credits 

- [x] 5. Implement the event bus and input surface with tests
  - Implement `packages/wraith-engine/src/events.ts`: `EventBus` with subscribe/unsubscribe; emits `WraithEvent` values (`move_completed`, `move_blocked`, `room_changed` with `firstVisit`, `state_changed`); no DOM dependency.
  - Implement `packages/wraith-engine/src/input.ts`: pure key-to-action mapping for W, A, S, D and arrow keys; unrecognised input is a no-op.
  - Write unit tests: event emission for completed move, blocked move and room change; key-to-action mapping; unknown input produces no state change.
  - `_Requirements: 4.5, 6.1, 6.2, 6.3, 6.4_`
  - Keep it concise. Unit tests only for events and input, no extra property tests.



- [x] 6. Wire the engine together with tests
  - Implement `packages/wraith-engine/src/engine.ts`: `createEngineWorld(level)` gates on validator errors then wires state, movement, transition, events and input into the `EngineWorld` interface: `dispatch(action)`, read-only `state`, `on(listener)`, `save()`, `restore(saved)`, `restart()`. `restore` throws `StateError` when `currentRoomId` does not exist. `restart` rebuilds state from the originally loaded level.
  - Update `index.ts` to re-export the full public API.
  - In `input.ts`, remove the R key to restart mapping. Restart stays available only through `engine.restart()` and the `restart` action; the app will expose it through the Esc menu and win screen later. Update the input unit test to match.
  - Write unit tests: save/restore preserves all state fields; restart returns to initial state after arbitrary sequences; restore with unknown room throws.
  - Write property tests — **Property 8**: state serialisation round-trip (Requirement 5.2). **Property 9**: restart returns to initial state (Requirement 5.3).
  - `_Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.3, 6.4_`

- [ ] 7. Demo level fixture and integration tests
  - Create `packages/wraith-engine/src/fixtures/demo-level.json`: three rooms (`lobby`, `east_wing`, `north_room`); `lobby` connected to both others via two exits, each targeting its own named entry point; one locked-exit placeholder; perimeter walls; one note object per room; walkable start position; optional later-stage fields present with placeholder content; no Hostel 13 story content.
  - Write integration tests: demo level loads with zero validation errors; scripted walkthrough crosses every unlocked exit in both directions, arriving at the correct entry point; the player can walk in every room; engine state stays serialisable throughout; public API exports match the design.
  - `_Requirements: 7.1, 7.2, 7.3, 5.1_`

- [x] 8. Minimal canvas app in apps/hostel-13
  - Task 7 is intentionally skipped. `demo-level.json` already exists in `packages/wraith-engine/src/fixtures/`. Use it as it is.
  - Keep it minimal and concise to use as few credits as possible. Write no new tests, no README, no extra files beyond a renderer and `main.ts`, and do not start the dev server or verify in a browser.
  - Add a canvas renderer in `apps/hostel-13/src/` that draws the current room on a `<canvas>`: grid tiles, walls (solid fill), objects (simple coloured shapes), the player (distinct colour), and a simple neon glow. All drawn in code, no image files.
  - In `apps/hostel-13/src/main.ts`, add a keyboard handler that maps WASD and arrow keys to `InputAction` values (use `mapKeyToAction` from the engine) and calls `engine.dispatch`. The handler is owned by the app, not the engine.
  - Redraw the canvas on every `WraithEvent` and once at startup.
  - Import the engine through its workspace package name and load `demo-level.json` through the package, not a relative path.
  - `_Requirements: 6.1, 6.2, 6.4_`

- [ ] 9. Final checkpoint
  - Run `npx vitest run` at the monorepo root; confirm all unit, property and integration tests pass; confirm the engine package contains no DOM or rendering code; confirm every Requirement 1–7 is covered by at least one passing test.
  - `_Requirements: all_`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9"] }
  ]
}
```
## Notes

- Each task delivers implementation, unit tests and property tests together so the engine is always in a runnable state.
- All property tests use fast-check with at least 100 iterations, tagged per the design correctness properties.
- The engine package must contain no DOM or rendering code; the canvas app in `apps/hostel-13` is the only place rendering logic lives.
- Optional later-stage fields (`lock`, `variants`, `setFlags`, `winExit`, `introLines`, `winTextLines`, `hudObjectives`, `entryText`) are defined in the schema and preserved by the loader but not acted on until the engine-puzzles and engine-story specs are implemented.
