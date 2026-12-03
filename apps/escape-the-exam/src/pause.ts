// pause.ts — pure selection logic for the keyboard-only pause menu.
// No DOM, no engine imports.

export const PAUSE_OPTIONS = ["Resume", "Settings", "Quit to Title"] as const;
export type PauseOption = (typeof PAUSE_OPTIONS)[number];

export type PauseResult =
  | { kind: "moved"; selected: number }
  | { kind: "choose"; option: PauseOption }
  | { kind: "resume" }
  | { kind: "none" };

/**
 * Interpret a key press for the pause menu.
 * Up/W and Down/S move the selection (clamped), Enter chooses it,
 * Escape resumes. Every other key does nothing.
 */
export function handlePauseKey(selected: number, key: string): PauseResult {
  const last = PAUSE_OPTIONS.length - 1;
  const current = Math.min(last, Math.max(0, Math.trunc(selected) || 0));
  switch (key) {
    case "ArrowUp":
    case "w":
    case "W":
      return { kind: "moved", selected: Math.max(0, current - 1) };
    case "ArrowDown":
    case "s":
    case "S":
      return { kind: "moved", selected: Math.min(last, current + 1) };
    case "Enter":
      return { kind: "choose", option: PAUSE_OPTIONS[current] };
    case "Escape":
      return { kind: "resume" };
    default:
      return { kind: "none" };
  }
}
