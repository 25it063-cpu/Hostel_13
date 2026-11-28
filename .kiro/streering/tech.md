# Tech Steering — Wraith Engine

## Technology stack

- Language: TypeScript with strict mode enabled.
- Build tool: Vite.
- Package management: npm workspaces.
- Game rendering: HTML Canvas 2D.
- User interface: Plain HTML and CSS overlays.
- Unit testing: Vitest.
- Property-based testing: fast-check.
- Level format: JSON.
- Level validation: Schema validation and solvability checks.

## Monorepo structure

The repository uses npm workspaces.

- `packages/wraith-engine`: Reusable game engine.
- `apps/hostel-13`: First game application.
- `apps/escape-the-exam`: Future second application.

Each application must be independently runnable and buildable.

## Architecture rules

### 1. Pure game logic

Game logic must not depend on:
- DOM APIs.
- Canvas APIs.
- Browser rendering.
- Network requests.

Movement, collision, inventory, locks, interactions and progression must be implemented as pure, testable logic wherever practical.

### 2. Rendering

- Use Canvas 2D for the game world.
- Draw the grid, walls, player, objects and visual effects in code.
- Do not use game frameworks such as Phaser.
- Rendering reads game state and never modifies it.
- Keep rendering separate from game logic.

### 3. User interface

Use plain DOM and CSS for:
- Dialog boxes.
- Inventory overlays.
- Numeric code keypad.
- Multiple-choice quiz interface.
- HUD and objectives.
- Win screen.
- Accessibility announcements.

### 4. Game state

- Keep all game state inside one serialisable JavaScript object.
- Use reducer-style functions to update state.
- State must be saveable as JSON and restorable without losing information.
- Restarting must reset all game progress.

### 5. Level data

- Store levels as JSON files.
- Validate level data against a clearly defined schema.
- Reject invalid object types, missing fields and invalid positions.
- Validate that required progression is solvable.
- Warn about dialogue and note text exceeding the specified word limits.

### 6. Progression and locks

Support exactly these lock types:
- Item lock.
- Numeric code lock.
- Multiple-choice lock.

Unlocked locks must never relock.

Items must not be duplicated or accidentally lost.

Flags may select text variants but must never control lock access.

### 7. Accessibility

- All gameplay actions must work using the keyboard.
- Include an aria-live region for important game events.
- Respect `prefers-reduced-motion`.
- Do not make essential information available only through visual effects.

### 8. Offline operation

- No runtime network requests.
- No external APIs.
- No unnecessary third-party services.
- Games must work offline once loaded.

### 9. Code quality

- Prefer small, readable files.
- Use clear names and straightforward abstractions.
- Avoid unnecessary dependencies.
- Keep app-specific content out of the engine package.
- Do not introduce unnecessary frameworks or architectural complexity.

## Expected npm scripts

The repository must support:

- `npm run dev -w apps/hostel-13`
- `npm run dev -w apps/escape-the-exam`
- `npm test`
- `npm run validate-levels`

The level-validation script may initially be a stub during Stage 0, but it must become functional during the engine-story stage.

## Testing requirements

- Use Vitest for automated tests.
- Use fast-check for property-based tests.
- Test every game-state-changing function.
- Test movement and collision invariants.
- Test inventory and lock invariants.
- Test flag and text-variant behaviour.
- Test level solvability.

Run relevant tests before considering a task complete.

## Restrictions

Do not add:
- Phaser or other game engines.
- Unity-style frameworks.
- External art or audio assets.
- Runtime API dependencies.
- Unnecessary packages.
- Secrets or API keys.