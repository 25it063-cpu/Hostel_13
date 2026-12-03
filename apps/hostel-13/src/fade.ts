// fade.ts — full-screen black fade used between screens.
export const FADE_MS = 350;

const reduced = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let busy = false;
export function isFading(): boolean {
  return busy;
}

/** Fade to black, run `during` while black, fade back in. */
export async function fadeThrough(during: () => void | Promise<void>): Promise<void> {
  const el = document.getElementById("fade")!;
  const ms = reduced() ? 0 : FADE_MS;
  busy = true;
  el.style.transitionDuration = `${ms}ms`;
  el.style.opacity = "1";
  await wait(ms);
  try {
    await during();
  } finally {
    el.style.opacity = "0";
    await wait(ms);
    busy = false;
  }
}
