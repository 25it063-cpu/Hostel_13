# Product Steering — Wraith Engine

## Product vision

Wraith Engine is a lightweight, reusable TypeScript engine for building keyboard-controlled, top-down escape-room games.

The engine separates game logic from game content and presentation. New games should be creatable primarily through JSON level files and theme configuration, without modifying engine logic.

## First application: Hostel 13

Hostel 13 is the first game built using Wraith Engine.

It is a spooky, futuristic, cyber-haunt escape-room game set inside an experimental hostel.

The experience should combine:
- Exploration through connected rooms.
- Environmental storytelling.
- Inventory-based puzzles.
- Numeric code locks.
- Multiple-choice locks.
- Interactive notes and terminals.
- Ghost characters with changing dialogue.
- Optional secrets.
- A meaningful narrative reveal.

The atmosphere should be eerie, mysterious and occasionally humorous rather than excessively frightening.

## Second application: Escape the Exam

Escape the Exam is a future application that will reuse Wraith Engine.

It will transform educational questions into an escape-room-style learning experience.

It must be developed as a separate app without introducing Hostel 13-specific logic into the engine.

## Core product principles

1. Reusability: The engine must support multiple independent games.
2. Data-driven content: Rooms, objects, puzzles and text belong in level data.
3. Separation of concerns: Game logic, rendering, UI and app-specific content stay separate.
4. Accessibility: Every game action must be possible using a keyboard.
5. Reliability: Levels must be validated before gameplay.
6. Testability: Game-state changes must have automated tests.
7. Offline operation: Games must not require runtime network access.
8. Small scope: Prefer a lean, understandable engine over unnecessary features.

## Gameplay boundaries

The engine supports:
- Grid-based movement.
- Walkable rooms and walls.
- Connected room transitions.
- Items and inventory.
- Item, numeric-code and multiple-choice locks.
- Terminals, notes and ghosts.
- Conditional text and story flags.
- Objectives and win conditions.

Do not introduce combat, enemies, timers, crafting, moving obstacles or unrelated mechanics unless a future explicit specification requires them.

## Critical progression rule

Flags are for choosing dialogue, notes, terminal messages and objectives only.

Flags must never determine whether a lock opens.

Progression must depend exclusively on the lock's defined item, code or answer requirements.

## Development priorities

Build and test the reusable engine before implementing the complete Hostel 13 content.

Keep the first three engine stages focused on functionality and correctness. Visual polish comes later.

Do not implement the second application until the first application and engine are sufficiently complete.