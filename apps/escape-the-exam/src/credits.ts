// credits.ts — credits text and the pure scroll curve.
// Edit the credits text below. Each entry is one line; kind picks the style.

export const CREDITS_SPEED = 38; // px per second: slow on purpose

export type CreditsKind = "title" | "h" | "end" | "gap";

export const CREDITS_LINES: readonly { text: string; kind?: CreditsKind }[] = [
  { text: "ESCAPE THE EXAM", kind: "title" },
  { text: "YOU SURVIVED. PROBABLY." },
  { text: "", kind: "gap" },
  { text: "THE PEOPLE TO BLAME", kind: "h" },
  { text: "Mirdhula" },
  { text: "Writer. Developer. Escape room architect." },
  { text: "Had an idea. Made a game. Lost sleep. Questioned life choices. Repeated the process." },
  { text: "", kind: "gap" },
  { text: "THE DIGITAL ACCOMPLICES", kind: "h" },
  { text: "Kiro" },
  { text: "For turning questionable ideas into actual files." },
  { text: "Claude" },
  { text: "For the code, the debugging, and occasionally enabling the chaos." },
  { text: "TypeScript · Vite · Wraith Engine" },
  { text: "The machinery keeping this academic disaster operational." },
  { text: "Chatgpt" },
  { text: "The unpaid therapist who also writes code." },
  { text: "", kind: "gap" },
  { text: "SOUND DEPARTMENT", kind: "h" },
  { text: "\"Please, Run. (Horror, Creepy Music)\" by XomXomski, via Pixabay (Pixabay Content License)" },
  { text: "\"Scary Music Halloween Night\" by echoes_of_lumen, via Pixabay (Pixabay Content License)" },
  { text: "\"Suspense\" by AtlasAudio, via Pixabay (Pixabay Content License)" },
  { text: "Because even academic suffering deserves a soundtrack." },
  { text: "", kind: "gap" },
  { text: "SPECIAL THANKS", kind: "h" },
  { text: "To every student who has ever stared at an exam paper and reconsidered their entire existence." },
  { text: "This one's for you." },
  { text: "", kind: "gap" },
  { text: "THE END.", kind: "end" },
  { text: "Now go study. Or don't. I'm not your academic advisor." },
  { text: "© 2026 · ALL NERVES WERE FRIED IN THE MAKING OF THIS GAME." },
];

/** translateY (px) after `elapsedMs`: starts just below the view, loops once fully past the top. */
export function creditsOffset(elapsedMs: number, viewH: number, contentH: number): number {
  const travel = viewH + contentH;
  const d = (Math.max(0, elapsedMs) / 1000) * CREDITS_SPEED;
  return viewH - (d % travel);
}