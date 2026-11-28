# Structure Steering — Wraith Engine

## Repository layout

Use this structure for the Wraith Engine monorepo:

```text
Hostel13/
├── .kiro/
│   ├── steering/
│   │   ├── product.md
│   │   ├── tech.md
│   │   ├── structure.md
│   │   └── steering_design.md
│   └── specs/
│
├── docs/
│   ├── spec_engine-core_requirements.md
│   ├── spec_engine-puzzles_requirements.md
│   ├── spec_engine-story_requirements.md
│   ├── hostel13_story_bible_v2.md
│   └── kiro-log.md
│
├── packages/
│   └── wraith-engine/
│       ├── src/
│       │   ├── core/
│       │   ├── world/
│       │   ├── interaction/
│       │   ├── inventory/
│       │   ├── locks/
│       │   ├── progression/
│       │   ├── levels/
│       │   ├── ui/
│       │   └── render/
│       └── package.json
│
├── apps/
│   ├── hostel-13/
│   │   ├── public/
│   │   ├── levels/
│   │   ├── src/
│   │   ├── theme.json
│   │   └── package.json
│   │
│   └── escape-the-exam/
│       ├── public/
│       ├── levels/
│       ├── src/
│       ├── theme.json
│       └── package.json
│
├── package.json
├── package-lock.json
└── tsconfig.json
```

This is the intended destination structure, not a requirement to create every folder immediately.

## Folder responsibilities

### `.kiro/steering/`

Contains project-wide instructions for Kiro.

- `product.md`: Product vision and gameplay boundaries.
- `tech.md`: Technology choices and coding rules.
- `structure.md`: Repository organisation.
- `steering_design.md`: Visual design rules.

### `.kiro/specs/`

Contains Kiro specifications and their generated designs, requirements and task lists.

### `docs/`

Contains project documentation, requirements, story bibles and development notes.

Do not place game story content in steering files.

### `packages/wraith-engine/`

Contains reusable game-engine functionality.

Suggested responsibilities:

- `core/`: Game state and reducer-style updates.
- `world/`: Grid, walls, movement and collision.
- `interaction/`: Object interaction handling.
- `inventory/`: Item collection and inventory operations.
- `locks/`: Item, code and question locks.
- `progression/`: Flags, conditional text and win conditions.
- `levels/`: Level schema, loading and validation.
- `ui/`: Dialog, inventory, keypad, quiz and HUD.
- `render/`: Canvas drawing and visual effects.

Keep these modules independent of app-specific story content.

### `apps/hostel-13/`

Contains the first game application.

- `levels/`: Hostel 13 room data.
- `theme.json`: Cyber-haunt theme tokens.
- `src/`: Application entry point and app-specific integration.
- `public/`: Static assets if needed.

### `apps/escape-the-exam/`

Contains the future second application.

It reuses Wraith Engine but maintains its own levels, theme and application-specific UI.

## Dependency direction

- Applications may depend on Wraith Engine.
- Wraith Engine must never depend on either application.
- Shared game logic belongs in the engine.
- Story, questions, themes and app-specific text belong in the relevant application.

## File organisation rules

1. Prefer small files with one clear responsibility.
2. Keep names descriptive and consistent.
3. Avoid duplicate implementations.
4. Do not create unnecessary folders or placeholder files.
5. Do not move or rename existing files without a clear reason.
6. Add new modules only when required by an approved specification.
7. Keep the engine reusable and free of Hostel 13-specific assumptions.