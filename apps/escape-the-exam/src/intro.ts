// intro.ts — the opening cutscene: five scenes drawn entirely in code
// (silhouettes, parallax, glow), each with typewriter captions and a soft sound.
// Timeline helpers are pure and tested; drawing and sound live in createIntro.
import { visibleChars, shouldBlip } from "./typewriter.js";
import { drawScene1, drawScene2, drawScene3, drawScene4, drawScene5, finalLook, type SceneCtx } from "./introScenes.js";
import { blip, clockTick, doorSlam, ghostWhisper, lightsBuzz, paperRustle, titleBoom } from "./sfx.js";

export const SCENE_MS = [5000, 4600, 4600, 6000, 4600] as const;
export const INTRO_TOTAL_MS = SCENE_MS.reduce((a, b) => a + b, 0);
export const CAPTION_DELAY_MS = 400;
export const CAPTION_CPS = 30;
export const TITLE_TEXT = "ESCAPE THE EXAM";

export interface SceneAt {
  index: number;
  localMs: number;
  done: boolean;
}
/** Which scene `elapsedMs` falls in, and how far into it. */
export function sceneAt(elapsedMs: number): SceneAt {
  if (elapsedMs >= INTRO_TOTAL_MS) return { index: SCENE_MS.length - 1, localMs: SCENE_MS[SCENE_MS.length - 1], done: true };
  let t = Math.max(0, elapsedMs);
  for (let i = 0; i < SCENE_MS.length; i++) {
    if (t < SCENE_MS[i]) return { index: i, localMs: t, done: false };
    t -= SCENE_MS[i];
  }
  return { index: SCENE_MS.length - 1, localMs: 0, done: true };
}

/** Only Space and Escape skip, and never on key-repeat. */
export function isSkipKey(e: { key: string; repeat?: boolean }): boolean {
  return !e.repeat && (e.key === " " || e.key === "Escape");
}

const sentences = (s: string): string[] => (s.match(/[^.!?]+[.!?]+/g) ?? [s]).map((x) => x.trim());
/**
 * One caption per scene (the last is empty: the title card speaks for itself).
 * Uses the level's introLines where they fit, with plain fallbacks.
 */
export function introCaptions(introLines: readonly string[]): string[] {
  const a = sentences(introLines[0] ?? "");
  const hall = a.find((s) => /asleep/i.test(s)) ?? "You fell asleep in the exam hall.";
  const midnight = a.find((s) => /midnight/i.test(s)) ?? "It is midnight.";
  const notEmpty = a.find((s) => /not empty/i.test(s)) ?? "The school is not empty.";
  const rule = sentences(introLines[1] ?? "").find((s) => /nobody leaves/i.test(s));
  const invigilator = rule
    ? rule.replace(/^.*?\bsays\s+/i, "").replace(/^./, (c) => c.toUpperCase())
    : "Nobody leaves until every paper is passed.";
  return [midnight, hall, notEmpty, invigilator, ""];
}

type Ctx = CanvasRenderingContext2D;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export interface IntroHooks {
  onDone(): void;
}
export interface IntroController {
  start(now: number): void;
  readonly active: boolean;
  /** Draw one frame onto `g` (a w×h canvas). */
  frame(g: Ctx, w: number, h: number, now: number): void;
  skip(): void;
}

interface Cue {
  scene: number;
  atMs: number;
  play: () => void;
}
const CUES: Cue[] = [
  ...Array.from({ length: 10 }, (_, i): Cue => ({ scene: 0, atMs: 500 + i * 500, play: () => clockTick(i % 2 === 1) })),
  { scene: 1, atMs: 900, play: paperRustle },
  { scene: 2, atMs: 700, play: lightsBuzz },
  { scene: 2, atMs: 2900, play: doorSlam },
  { scene: 3, atMs: 400, play: ghostWhisper },
  { scene: 4, atMs: 500, play: titleBoom },
];

export function createIntro(
  introLines: readonly string[],
  hooks: IntroHooks,
  reducedMotion: () => boolean
): IntroController {
  const captions = introCaptions(introLines);
  let startedAt = 0;
  let active = false;
  let fired = new Set<number>();
  let blipped = 0;
  let lastScene = -1;

  function finish(): void {
    if (!active) return;
    active = false;
    hooks.onDone();
  }

  function frame(g: Ctx, w: number, h: number, now: number): void {
    if (!active) return;
    const elapsed = now - startedAt;
    const sc = sceneAt(elapsed);
    if (sc.done) {
      finish();
      return;
    }
    if (sc.index !== lastScene) {
      lastScene = sc.index;
      blipped = 0;
    }
    CUES.forEach((c, i) => {
      if (!fired.has(i) && c.scene === sc.index && sc.localMs >= c.atMs) {
        fired.add(i);
        c.play();
      }
    });

    const dur = SCENE_MS[sc.index];
    const local = sc.localMs / 1000;
    const p = sc.localMs / dur;
    const calm = reducedMotion();
    const s = Math.max(w / 1600, h / 900);
    const sc3 = { g, local, dur: dur / 1000, p, calm };

    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.scale(s, s);
    [drawScene1, drawScene2, drawScene3, drawScene4, (c: SceneCtx) => drawScene5(c, TITLE_TEXT)][sc.index](sc3);
    g.restore();

    // vignette, grain and flicker, then the per-scene fade through black
    finalLook(g, w, h, sc.localMs, calm);
    const fadeIn = clamp01(sc.localMs / 500);
    const fadeOut = sc.index === SCENE_MS.length - 1 ? clamp01((sc.localMs - (dur - 1000)) / 1000) : clamp01((sc.localMs - (dur - 400)) / 400);
    const black = Math.max(sc.index === 0 || sc.index === 4 ? 1 - fadeIn : (1 - fadeIn) * 0.8, fadeOut);
    if (black > 0) {
      g.fillStyle = `rgba(0,0,0,${black})`;
      g.fillRect(0, 0, w, h);
    }
    // caption
    const text = captions[sc.index];
    if (text) {
      const shown = visibleChars(sc.localMs - CAPTION_DELAY_MS, text.length, CAPTION_CPS);
      if (shown > blipped) {
        if (shouldBlip(text, blipped, shown)) blip(sc.index === 3 ? 0.55 : 1);
        blipped = shown;
      }
      const fs = Math.max(16, Math.round(h * 0.04));
      g.font = `${fs}px Georgia, serif`;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      const y = h - fs * 2.2;
      g.fillStyle = "rgba(0,0,0,0.55)";
      const full = g.measureText(text).width;
      g.fillRect(w / 2 - full / 2 - fs, y - fs * 1.1, full + fs * 2, fs * 1.8);
      g.fillStyle = sc.index === 3 ? "#ff9a9a" : "#f4f0e4";
      g.textAlign = "left";
      g.fillText(text.slice(0, shown), w / 2 - full / 2, y);
    }
    // skip hint
    const hs = Math.max(11, Math.round(h * 0.022));
    g.font = `${hs}px sans-serif`;
    g.textAlign = "right";
    g.fillStyle = "rgba(244,240,228,0.5)";
    g.fillText("Space / Esc to skip", w - hs, h - hs);
  }

  return {
    start(now) {
      startedAt = now;
      active = true;
      fired = new Set();
      blipped = 0;
      lastScene = -1;
    },
    get active() {
      return active;
    },
    frame,
    skip: finish,
  };
}
