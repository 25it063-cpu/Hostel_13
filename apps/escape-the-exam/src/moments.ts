// moments.ts — pure timing curves and text for room-entry moments (door swing, push-in,
// fades, title card, light flicker, lock fx, room stings). Rendering lives in renderer.ts.

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const smooth = (t: number): number => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

// --- Leaving a room through a door -------------------------------------------------
export const SWING_MS = 320; // door swings open
export const PUSH_START_MS = 220; // camera push-in begins while the door finishes opening
export const PUSH_END_MS = 640;
export const FADE_OUT_START_MS = 520;
export const EXIT_MS = 820; // fade is black here; the room changes
export const PUSH_ZOOM = 1.14;
export const FADE_IN_MS = 380;
export const WALK_IN_MS = 650;

/** Door opening 0 (shut) .. 1 (wide) while leaving. */
export function swingAmount(ms: number): number {
  return smooth(ms / SWING_MS);
}
/** Camera zoom multiplier during the exit push-in. */
export function pushZoom(ms: number): number {
  return 1 + (PUSH_ZOOM - 1) * smooth((ms - PUSH_START_MS) / (PUSH_END_MS - PUSH_START_MS));
}
/** Black overlay opacity: fades to 1 during the exit, then from 1 to 0 on arrival (`ms` since arrival). */
export function fadeOutAlpha(ms: number): number {
  return smooth((ms - FADE_OUT_START_MS) / (EXIT_MS - FADE_OUT_START_MS));
}
export function fadeInAlpha(ms: number): number {
  return 1 - smooth(ms / FADE_IN_MS);
}

// --- Title card --------------------------------------------------------------------
export const TITLE_MS = 2000;
const TITLE_FADE_IN_MS = 450;
const TITLE_FADE_OUT_MS = 350;
export const TITLE_SKIP_MS = 200;

/** Chalk card opacity at `ms` after entry; `skippedAt` is when the player moved (or null). */
export function titleAlpha(ms: number, skippedAt: number | null = null): number {
  if (ms < 0 || ms >= TITLE_MS) return 0;
  let a = Math.min(smooth(ms / TITLE_FADE_IN_MS), 1 - smooth((ms - (TITLE_MS - TITLE_FADE_OUT_MS)) / TITLE_FADE_OUT_MS));
  if (skippedAt !== null && ms >= skippedAt) a = Math.min(a, 1 - clamp01((ms - skippedAt) / TITLE_SKIP_MS));
  return clamp01(a);
}

const PAPERS: Record<string, [number, string]> = {
  classroom1: [1, "CLASSROOM 1"],
  library: [2, "LIBRARY"],
  classroom2: [3, "CLASSROOM 2"],
  office: [4, "PRINCIPAL'S OFFICE"],
  exam: [5, "FINAL EXAM"],
};

/** "PAPER 1 · CLASSROOM 1"; the entrance, which has no paper, is just "SCHOOL GATE". */
export function titleFor(roomId: string): string {
  const p = PAPERS[roomId];
  if (p) return `PAPER ${p[0]} · ${p[1]}`;
  return roomId === "entrance" ? "SCHOOL GATE" : roomId.replace(/_/g, " ").toUpperCase();
}

// --- Lights flickering on ------------------------------------------------------------
export const FLICKER_MS = 900;
const FLICKER_STEPS = [0, 0.7, 0.05, 0.55, 0.1, 0.9, 0.35, 1];
/** Light level 0..1 at `ms` after entry (1 once the flicker is over). */
export function flickerLevel(ms: number): number {
  if (ms >= FLICKER_MS) return 1;
  if (ms < 0) return 0;
  return FLICKER_STEPS[Math.floor((ms / FLICKER_MS) * FLICKER_STEPS.length)];
}

// --- Door locks ----------------------------------------------------------------------
export const SHAKE_MS = 420;
export const UNLOCK_MS = 600;
export const AJAR = 0.22;
export const CHAIN_FALL_MS = 1000;

/** Horizontal lock-shake offset in px (decays over SHAKE_MS). */
export function lockShakeX(ms: number): number {
  if (ms < 0 || ms >= SHAKE_MS) return 0;
  return Math.sin(ms * 0.11) * 4 * (1 - ms / SHAKE_MS);
}
/** Red/green flash opacity (peaks early, gone by `total`). */
export function flashAlpha(ms: number, total: number): number {
  if (ms < 0 || ms >= total) return 0;
  return Math.pow(1 - ms / total, 1.5);
}
/** How far an unlocked door stands open (0..AJAR) `ms` after unlocking. */
export function ajarAmount(ms: number): number {
  return AJAR * smooth(ms / UNLOCK_MS);
}

// --- Room stings ---------------------------------------------------------------------
export interface StingNote {
  at: number; // seconds after entry
  freq: number;
  dur: number;
  type: OscillatorType;
  gain: number;
}
const STINGS: Record<string, StingNote[]> = {
  entrance: [
    { at: 0, freq: 196, dur: 1.2, type: "sine", gain: 0.05 },
    { at: 0.35, freq: 293.66, dur: 1.2, type: "sine", gain: 0.035 },
  ],
  classroom1: [
    { at: 0, freq: 880, dur: 0.12, type: "triangle", gain: 0.04 },
    { at: 0.18, freq: 660, dur: 0.18, type: "triangle", gain: 0.04 },
  ],
  library: [
    { at: 0, freq: 1046.5, dur: 0.9, type: "sine", gain: 0.035 },
    { at: 0.25, freq: 1318.5, dur: 1.1, type: "sine", gain: 0.03 },
  ],
  classroom2: [
    { at: 0, freq: 740, dur: 0.12, type: "triangle", gain: 0.04 },
    { at: 0.16, freq: 740, dur: 0.12, type: "triangle", gain: 0.04 },
    { at: 0.32, freq: 554.37, dur: 0.25, type: "triangle", gain: 0.04 },
  ],
  office: [
    { at: 0, freq: 98, dur: 1.5, type: "sawtooth", gain: 0.03 },
    { at: 0.2, freq: 146.83, dur: 1.3, type: "sine", gain: 0.03 },
  ],
  exam: [
    { at: 0, freq: 110, dur: 1.6, type: "sine", gain: 0.05 },
    { at: 0.1, freq: 155.56, dur: 1.5, type: "sine", gain: 0.04 },
  ],
};
const DEFAULT_STING: StingNote[] = [{ at: 0, freq: 330, dur: 0.8, type: "sine", gain: 0.04 }];

export function stingFor(roomId: string): StingNote[] {
  return STINGS[roomId] ?? DEFAULT_STING;
}
