// typewriter.ts — pure helpers for the dialog typewriter effect.

export const CHARS_PER_SECOND = 55;

/** Number of characters visible after `elapsedMs`. */
export function visibleChars(elapsedMs: number, total: number, cps = CHARS_PER_SECOND): number {
  return Math.min(total, Math.max(0, Math.floor((elapsedMs / 1000) * cps)));
}

/** A blip plays every second revealed character, never on whitespace. */
export function shouldBlip(text: string, prev: number, next: number): boolean {
  if (next <= prev) return false;
  if (Math.floor(next / 2) <= Math.floor(prev / 2)) return false;
  return /\S/.test(text[next - 1] ?? "");
}
