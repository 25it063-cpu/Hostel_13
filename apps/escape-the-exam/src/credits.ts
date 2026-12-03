// credits.ts — credits text and the pure scroll curve.

export const CREDITS_SPEED = 38; // px per second: slow on purpose

export const CREDITS_LINES: readonly { text: string; kind?: "h" | "todo" | "gap" }[] = [
  { text: "ESCAPE THE EXAM", kind: "h" },
  { text: "", kind: "gap" },
  { text: "Created by Mirdhula" },
  { text: "", kind: "gap" },
  { text: "Built with", kind: "h" },
  { text: "Kiro" },
  { text: "Claude" },
  { text: "TypeScript" },
  { text: "Vite" },
  { text: "The Wraith Engine" },
  { text: "", kind: "gap" },
  { text: "Music and Art", kind: "h" },
  { text: "[ MUSIC AND ART CREDITS GO HERE ]", kind: "todo" },
  { text: "", kind: "gap" },
  { text: "Thanks for playing." },
];

/** translateY (px) after `elapsedMs`: starts just below the view, loops once fully past the top. */
export function creditsOffset(elapsedMs: number, viewH: number, contentH: number): number {
  const travel = viewH + contentH;
  const d = (Math.max(0, elapsedMs) / 1000) * CREDITS_SPEED;
  return viewH - (d % travel);
}
