// lighting.ts — darkness, flashlight cone, prop lights, dust, glints, vignette and grain.
// Pure light maths (lightLevel, flicker) is separate from the canvas drawing so it can be tested.

import type { Room } from "wraith-engine";
import { TILE, isInteractable } from "./physics.js";

export const DARKNESS = "rgba(3,14,16,0.92)";
export const CONE_RANGE = 5.2 * TILE;
export const CONE_HALF = 0.5; // radians
export const AMBIENT_R = 1.0 * TILE;
const CONE_LAYERS = 7;

export interface Light {
  x: number; // world px
  y: number;
  r: number; // radius px
  color: [number, number, number];
  intensity: number; // 0..1
  phase: number;
}

export interface Flashlight {
  on: boolean;
  x: number;
  y: number;
  angle: number; // radians, 0 = east, +π/2 = south
}

export interface ViewXform {
  zoom: number;
  /** screen = (world.x * zoom + ox, world.y * zoom * sq + oy) */
  ox: number;
  oy: number;
  /** Vertical squash of the floor plane (default 1). Lights become floor ellipses. */
  sq?: number;
}

const WARM: [number, number, number] = [255, 170, 80];
const SCREEN_GLOW: [number, number, number] = [90, 255, 170];

/** Lamps and desks per room, as tile-centre coordinates (level data is not modified). */
const PROP_LIGHTS: Record<string, { col: number; row: number; radius: number; intensity: number }[]> = {
  entrance: [
    { col: 2, row: 1, radius: 2.6, intensity: 0.9 },
    { col: 9, row: 2, radius: 2.4, intensity: 0.8 },
  ],
  classroom1: [{ col: 5, row: 3, radius: 2.8, intensity: 0.8 }],
  classroom2: [{ col: 5, row: 3, radius: 2.8, intensity: 0.8 }],
  library: [
    { col: 4, row: 3, radius: 3.1, intensity: 1 }, // the library desk
    { col: 9, row: 1, radius: 2.2, intensity: 0.7 },
  ],
  office: [{ col: 6, row: 2, radius: 3.2, intensity: 1 }], // the office lamp
  exam: [{ col: 5, row: 4, radius: 2.8, intensity: 0.8 }],
};

/** Warm lamp pools for the room plus a dim green glow from each terminal. */
export function lightsForRoom(room: Room): Light[] {
  const out: Light[] = [];
  (PROP_LIGHTS[room.id] ?? []).forEach((l, i) =>
    out.push({
      x: (l.col + 0.5) * TILE,
      y: (l.row + 0.5) * TILE,
      r: l.radius * TILE,
      color: WARM,
      intensity: l.intensity,
      phase: i * 1.7 + 0.3,
    })
  );
  room.objects.forEach((o, i) => {
    if (o.type !== "terminal") return;
    out.push({
      x: (o.position.col + 0.5) * TILE,
      y: (o.position.row + 0.5) * TILE,
      r: 1.5 * TILE,
      color: SCREEN_GLOW,
      intensity: 0.45,
      phase: i * 2.3,
    });
  });
  return out;
}

/** Gentle deterministic flicker around 1 (t in ms). `amount` is the peak deviation. */
export function flicker(t: number, phase: number, amount: number): number {
  const n =
    0.6 * Math.sin(t * 0.017 + phase * 7) +
    0.4 * Math.sin(t * 0.043 + phase * 3) +
    0.25 * Math.sin(t * 0.11 + phase);
  return 1 + amount * (n / 1.25);
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** How lit a world point is, 0 (dark) to 1 (fully lit). */
export function lightLevel(
  x: number,
  y: number,
  fl: Flashlight,
  lights: readonly Light[],
  t: number,
  motion = true
): number {
  const dx = x - fl.x;
  const dy = y - fl.y;
  const d = Math.hypot(dx, dy);
  const ambientR = fl.on ? AMBIENT_R : AMBIENT_R * 0.7;
  let level = Math.max(0, 1 - d / ambientR) * 0.85;
  if (fl.on && d < CONE_RANGE) {
    const diff = d < 1e-6 ? 0 : angleDiff(Math.atan2(dy, dx), fl.angle);
    const side = 1 - smoothstep(CONE_HALF * 0.55, CONE_HALF, diff);
    level = Math.max(level, side * Math.pow(1 - d / CONE_RANGE, 0.8));
  }
  for (const l of lights) {
    const ld = Math.hypot(x - l.x, y - l.y);
    if (ld >= l.r) continue;
    const f = motion ? flicker(t, l.phase, 0.06) : 1;
    level = Math.max(level, Math.pow(1 - ld / l.r, 1.5) * l.intensity * f);
  }
  return Math.min(1, level);
}

// --- Canvas drawing ----------------------------------------------------------------

let darkCanvas: HTMLCanvasElement | null = null;
let grainCanvas: HTMLCanvasElement | null = null;

const sx = (v: ViewXform, wx: number): number => wx * v.zoom + v.ox;
// Light drawing happens under ctx.scale(1, sq), so y is expressed before that squash.
const sqOf = (v: ViewXform): number => v.sq ?? 1;
const sy = (v: ViewXform, wy: number): number => wy * v.zoom + v.oy / sqOf(v);

function radial(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  stops: [number, string][]
): CanvasGradient {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  return grad;
}

function sector(g: CanvasRenderingContext2D, x: number, y: number, r: number, a0: number, a1: number): void {
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y, r, a0, a1);
  g.closePath();
}

/** Fill the screen with darkness and cut out the flashlight cone, ambient circle and prop pools. */
export function drawDarkness(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  dpr: number,
  v: ViewXform,
  fl: Flashlight,
  lights: readonly Light[],
  t: number,
  motion: boolean
): void {
  const pw = ctx.canvas.width;
  const ph = ctx.canvas.height;
  if (!darkCanvas) darkCanvas = document.createElement("canvas");
  if (darkCanvas.width !== pw || darkCanvas.height !== ph) {
    darkCanvas.width = pw;
    darkCanvas.height = ph;
  }
  const g = darkCanvas.getContext("2d");
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, pw, ph);
  g.fillStyle = DARKNESS;
  g.fillRect(0, 0, pw, ph);
  g.setTransform(dpr, 0, 0, dpr * sqOf(v), 0, 0);
  g.globalCompositeOperation = "destination-out";

  const px = sx(v, fl.x);
  const py = sy(v, fl.y);
  const fk = motion ? flicker(t, 0.5, 0.04) : 1;

  // Ambient circle.
  const ar = (fl.on ? AMBIENT_R : AMBIENT_R * 0.7) * v.zoom * fk;
  g.fillStyle = radial(g, px, py, ar, [
    [0, "rgba(0,0,0,0.8)"],
    [0.6, "rgba(0,0,0,0.4)"],
    [1, "rgba(0,0,0,0)"],
  ]);
  g.beginPath();
  g.arc(px, py, ar, 0, Math.PI * 2);
  g.fill();

  // Cone: stacked sectors of decreasing width give soft angular edges.
  if (fl.on) {
    const range = CONE_RANGE * v.zoom * fk;
    for (let i = 0; i < CONE_LAYERS; i++) {
      const half = CONE_HALF * (1 - (i / CONE_LAYERS) * 0.5);
      g.fillStyle = radial(g, px, py, range, [
        [0, "rgba(0,0,0,0.2)"],
        [0.5, "rgba(0,0,0,0.16)"],
        [1, "rgba(0,0,0,0)"],
      ]);
      sector(g, px, py, range, fl.angle - half, fl.angle + half);
      g.fill();
    }
  }

  // Prop light pools.
  for (const l of lights) {
    const f = motion ? flicker(t, l.phase, 0.06) : 1;
    const r = l.r * v.zoom * f;
    const cx = sx(v, l.x);
    const cy = sy(v, l.y);
    if (cx + r < 0 || (cy + r) * sqOf(v) < 0 || cx - r > cssW || (cy - r) * sqOf(v) > cssH) continue;
    const a = Math.min(1, l.intensity * 0.95);
    g.fillStyle = radial(g, cx, cy, r, [
      [0, `rgba(0,0,0,${a})`],
      [0.5, `rgba(0,0,0,${a * 0.55})`],
      [1, "rgba(0,0,0,0)"],
    ]);
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }

  g.globalCompositeOperation = "source-over";
  ctx.drawImage(darkCanvas, 0, 0, cssW, cssH);
}

/** Warm/cool colour pools and a faint beam tint, added on top of the darkness. */
export function drawLightGlow(
  ctx: CanvasRenderingContext2D,
  v: ViewXform,
  fl: Flashlight,
  lights: readonly Light[],
  t: number,
  motion: boolean
): void {
  ctx.save();
  ctx.scale(1, sqOf(v));
  ctx.globalCompositeOperation = "lighter";
  for (const l of lights) {
    const f = motion ? flicker(t, l.phase, 0.08) : 1;
    const r = l.r * v.zoom * f;
    const cx = sx(v, l.x);
    const cy = sy(v, l.y);
    const [cr, cg, cb] = l.color;
    const a = 0.2 * l.intensity * f;
    ctx.fillStyle = radial(ctx, cx, cy, r, [
      [0, `rgba(${cr},${cg},${cb},${a})`],
      [0.6, `rgba(${cr},${cg},${cb},${a * 0.35})`],
      [1, `rgba(${cr},${cg},${cb},0)`],
    ]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (fl.on) {
    const px = sx(v, fl.x);
    const py = sy(v, fl.y);
    const range = CONE_RANGE * v.zoom;
    ctx.fillStyle = radial(ctx, px, py, range, [
      [0, "rgba(255,228,175,0.13)"],
      [1, "rgba(255,228,175,0)"],
    ]);
    sector(ctx, px, py, range, fl.angle - CONE_HALF * 0.8, fl.angle + CONE_HALF * 0.8);
    ctx.fill();
  }
  ctx.restore();
}

const frac = (n: number): number => n - Math.floor(n);
const DUST_COUNT = 70;

/** Slow-drifting dust motes, visible only where light falls. Expects the world transform. */
export function drawDust(
  ctx: CanvasRenderingContext2D,
  cam: { x: number; y: number },
  view: { w: number; h: number },
  fl: Flashlight,
  lights: readonly Light[],
  t: number,
  motion: boolean
): void {
  const time = motion ? t / 1000 : 0;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < DUST_COUNT; i++) {
    const s1 = frac(Math.sin(i * 12.9898) * 43758.5453);
    const s2 = frac(Math.sin(i * 78.233) * 12345.6789);
    const s3 = frac(Math.sin(i * 39.346) * 9876.5432);
    const x = cam.x - view.w / 2 + (((s1 * view.w + time * (4 + s3 * 6)) % view.w) + view.w) % view.w;
    const y =
      cam.y - view.h / 2 +
      (((s2 * view.h + time * (1.5 + s1 * 3)) % view.h) + view.h) % view.h +
      Math.sin(time * 0.6 + i) * 6;
    const level = lightLevel(x, y, fl, lights, t, motion);
    if (level < 0.06) continue;
    const twinkle = motion ? 0.65 + 0.35 * Math.sin(time * 1.3 + i * 2.1) : 1;
    ctx.fillStyle = `rgba(225,238,228,${Math.min(0.55, level * 0.6) * twinkle})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + s3 * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Faint pulsing amber glint on interactables that sit in the dark. Expects the world transform. */
export function drawGlints(
  ctx: CanvasRenderingContext2D,
  room: Room,
  removed: readonly string[],
  unlocked: readonly string[],
  fl: Flashlight,
  lights: readonly Light[],
  t: number,
  motion: boolean
): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const o of room.objects) {
    if (removed.includes(o.id) || !isInteractable(o, unlocked)) continue;
    const cx = (o.position.col + 0.5) * TILE;
    const cy = (o.position.row + 0.5) * TILE;
    const dark = 1 - Math.min(1, lightLevel(cx, cy, fl, lights, t, motion) * 1.6);
    if (dark <= 0.02) continue;
    const pulse = motion ? 0.5 + 0.5 * Math.sin(t / 650 + o.position.col * 1.3 + o.position.row) : 0.5;
    const a = dark * (0.12 + 0.2 * pulse);
    const r = 16 + 6 * pulse;
    ctx.fillStyle = radial(ctx, cx, cy - 6, r, [
      [0, `rgba(255,190,60,${a})`],
      [1, "rgba(255,190,60,0)"],
    ]);
    ctx.beginPath();
    ctx.arc(cx, cy - 6, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Screen-space vignette and light film grain. */
export function drawVignetteAndGrain(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  motion: boolean
): void {
  const g = radial(ctx, cssW / 2, cssH / 2, Math.hypot(cssW, cssH) / 2, [
    [0.45, "rgba(0,0,0,0)"],
    [1, "rgba(0,0,0,0.6)"],
  ]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cssW, cssH);

  if (!grainCanvas) {
    grainCanvas = document.createElement("canvas");
    grainCanvas.width = grainCanvas.height = 128;
    const gc = grainCanvas.getContext("2d");
    if (gc) {
      const img = gc.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      gc.putImageData(img, 0, 0);
    }
  }
  const pat = ctx.createPattern(grainCanvas, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.globalCompositeOperation = "overlay";
  const ox = motion ? Math.floor(Math.random() * 128) : 0;
  const oy = motion ? Math.floor(Math.random() * 128) : 0;
  ctx.translate(-ox, -oy);
  ctx.fillStyle = pat;
  ctx.fillRect(ox, oy, cssW, cssH);
  ctx.restore();
}
