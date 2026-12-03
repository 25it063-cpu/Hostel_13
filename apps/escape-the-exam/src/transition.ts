// transition.ts — pure alpha curve for the room-change fade.

export const TRANSITION_MS = 400;

/** Overlay opacity at `elapsedMs`: 1 at 0, easing out to 0 at TRANSITION_MS. */
export function transitionAlpha(elapsedMs: number): number {
  const t = Math.min(1, Math.max(0, elapsedMs / TRANSITION_MS));
  const eased = t * t * (3 - 2 * t); // smoothstep
  return 1 - eased;
}
