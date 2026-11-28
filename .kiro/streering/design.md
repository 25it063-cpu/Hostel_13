---
inclusion: manual
---

# Design Steering — Cyber-Haunt

## Visual identity

The visual identity is called Cyber-Haunt.

It combines:
- Futuristic technology.
- Abandoned hostel atmosphere.
- Neon lighting.
- Mysterious holographic interfaces.
- Subtle supernatural details.

The experience should feel eerie, atmospheric and playful rather than aggressively horror-themed.

## Colour palette

Default colours:

- Background: `#07060d`
- Primary neon cyan: `#00f0ff`
- Secondary purple: `#9b5de5`
- Accent pink: `#ff3cac`
- Main text: `#e8faff`
- Muted text: `#8794a5`
- Panel background: `#11101c`
- Border: `#263746`
- Warning: `#ffb347`
- Error: `#ff5470`
- Success: `#5cffb1`

Use theme tokens rather than hardcoding app-specific colours into the engine.

## Typography

- Use readable sans-serif typography.
- Use a futuristic display style sparingly for titles and headings.
- Keep body text clear and comfortable to read.
- Maintain strong contrast between text and background.
- Avoid decorative fonts for important instructions.

## Game world

- Render the world using Canvas 2D.
- Use a grid-based visual layout.
- Use neon outlines and restrained glow effects.
- Keep walls, floors, objects and player visually distinguishable.
- Use code-drawn visuals instead of external art assets.

## Interface

Style the following consistently:
- HUD and current objective.
- Dialog box.
- Inventory overlay.
- Numeric keypad.
- Multiple-choice quiz.
- Room transition.
- Win screen.

Interfaces should be readable, compact and keyboard-accessible.

## Atmosphere

Later visual-polish stages may introduce:
- Neon glow.
- Gentle flickering lights.
- Soft scanlines.
- Background vignette.
- Light fog.
- Glowing ghost wisps.
- Small particle trails.
- Brief glitch effects.
- Room transition fades.

Effects must never obscure important text or gameplay information.

Respect `prefers-reduced-motion` by disabling motion-heavy effects.

## Interaction feedback

- Use subtle visual feedback for successful interactions.
- Make locked and unlocked states visually distinct.
- Make selected quiz options easy to identify.
- Give important events clear feedback.
- Avoid excessive animations and distracting effects.

## Responsive design

- The game should remain usable at common desktop browser sizes.
- Keep the game world centred.
- Scale the canvas without distorting the grid.
- Ensure overlays fit within the available screen.

## Design restrictions

- Do not introduce external image or audio assets.
- Do not use app-specific colours inside the engine.
- Do not sacrifice readability for visual effects.
- Do not implement visual polish during the initial engine stages.
- Apply this design guidance only when explicitly requested through `#design`.