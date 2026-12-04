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

/** Enter (or Space) continues from the title card, never on key-repeat. */
export function isContinueKey(e: { key: string; repeat?: boolean }): boolean {
  return !e.repeat && (e.key === "Enter" || e.key === " ");
}
/** Title-card caption: the goal sentence from the level, with a plain fallback. Pure. */
export function titleCardCaption(introLines: readonly string[]): string {
  const goal = sentences(introLines[2] ?? "").find((s) => /gate key/i.test(s)) ?? "Find the gate key.";
  return `${goal} Pass every paper to get out.`;
}
/** Only Space and Escape skip, and never on key-repeat. */
export function isSkipKey(e: { key: string; repeat?: boolean }): boolean {
  return !e.repeat && (e.key === " " || e.key === "Escape");
}

const sentences = (s: string): string[] => (s.match(/[^.!?]+[.!?]+/g) ?? [s]).map((x) => x.trim());
/**
 * One caption per scene. The title card (last) gets its own caption from titleCardCaption().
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
/** Greedy word wrap to `max` px using the current font. */
function wrap(g: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}
function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export interface IntroHooks {
  onDone(): void;
  /** The title card is showing (fires once per run). */
  onTitleCard?(): void;
}
export interface IntroController {
  start(now: number): void;
  readonly active: boolean;
  /** Draw one frame onto `g` (a w×h canvas). */
  frame(g: Ctx, w: number, h: number, now: number): void;
  skip(): void;
  /** True while the title card waits for Enter. */
  readonly holding: boolean;
  /** Leave the title card (Enter / click). */
  continue(): void;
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
  captions[captions.length - 1] = titleCardCaption(introLines);
  const LAST = SCENE_MS.length - 1;
  const HOLD_MS = SCENE_MS[LAST] - 1000; // freeze the title card just before its fade-out
  let titleShown = false;
  let holding = false;
  let leaveAt = 0; // when Enter was pressed (the title card fades out from here)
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
    const total = now - startedAt;
    const holdStart = INTRO_TOTAL_MS - SCENE_MS[LAST] + HOLD_MS;
    let elapsed = total;
    if (leaveAt) elapsed = holdStart + (now - leaveAt); // play the 1 s fade-out, then finish
    else if (total >= holdStart) {
      elapsed = holdStart;
      holding = true;
    }
    const sc = sceneAt(elapsed);
    if (sc.done) {
      finish();
      return;
    }
    if (sc.index === LAST && !titleShown) {
      titleShown = true;
      hooks.onTitleCard?.();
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
    // caption: wrapped, centred, typed out on a soft box with a shadow
    const text = captions[sc.index];
    if (text) {
      const shown = visibleChars(sc.localMs - CAPTION_DELAY_MS, text.length, CAPTION_CPS);
      if (shown > blipped) {
        if (shouldBlip(text, blipped, shown)) blip(sc.index === 3 ? 0.55 : 1);
        blipped = shown;
      }
      const isCard = sc.index === LAST;
      const fs = Math.max(18, Math.round(h * (isCard ? 0.036 : 0.042)));
      g.font = `${isCard ? "italic " : ""}${fs}px Georgia, serif`;
      g.textBaseline = "middle";
      g.textAlign = "left";
      const lines = wrap(g, text, Math.min(w * 0.8, fs * 30));
      const lh = fs * 1.35;
      const widest = Math.max(...lines.map((l) => g.measureText(l).width));
      const boxH = lines.length * lh + fs * 0.9;
      const boxY = isCard ? h * 0.72 - boxH / 2 : h - fs * 1.6 - boxH;
      const alpha = clamp01((sc.localMs - CAPTION_DELAY_MS + 200) / 300) * (1 - black);
      g.save();
      g.globalAlpha = alpha;
      g.fillStyle = "rgba(0,0,0,0.6)";
      roundRect(g, w / 2 - widest / 2 - fs, boxY, widest + fs * 2, boxH, fs * 0.4);
      g.fill();
      g.shadowColor = "rgba(0,0,0,0.9)";
      g.shadowBlur = fs * 0.4;
      g.fillStyle = sc.index === 3 ? "#ff9a9a" : "#f4f0e4";
      let left = shown;
      lines.forEach((line, i) => {
        const part = line.slice(0, Math.max(0, left));
        left -= line.length + 1;
        const lw = g.measureText(line).width;
        g.fillText(part, w / 2 - lw / 2, boxY + fs * 0.45 + lh * (i + 0.5));
      });
      g.restore();
    }
    if (holding && !leaveAt) {
      // Press Enter to continue (slow pulse; steady with reduced motion)
      const ps = Math.max(14, Math.round(h * 0.028));
      g.save();
      g.font = `${ps}px Georgia, serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.globalAlpha = calm ? 0.85 : 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(now / 450));
      g.fillStyle = "#f4f0e4";
      g.shadowColor = "rgba(0,0,0,0.9)";
      g.shadowBlur = ps * 0.5;
      g.fillText("Press Enter to continue", w / 2, h - ps * 2.4);
      g.restore();
    } else if (sc.index !== LAST) {
      // skip hint
      const hs = Math.max(11, Math.round(h * 0.022));
      g.font = `${hs}px sans-serif`;
      g.textAlign = "right";
      g.textBaseline = "alphabetic";
      g.fillStyle = "rgba(244,240,228,0.5)";
      g.fillText("Space / Esc to skip", w - hs, h - hs);
    }
  }  return {
    start(now) {
      startedAt = now;
      active = true;
      fired = new Set();
      blipped = 0;
      lastScene = -1;
      titleShown = false;
      holding = false;
      leaveAt = 0;
    },
    get holding() {
      return holding;
    },
    continue() {
      if (active && holding && !leaveAt) leaveAt = performance.now();
    },
    get active() {
      return active;
    },
    frame,
    skip: finish,
  };
}
