// introScenes.ts — the intro cutscene visuals, drawn entirely in code.
// One function per scene (drawScene1..5), each driven by a small timeline
// table (T1..T5, seconds or 0..1 progress) so timings are easy to tweak.
// Shared look: layered perspective, easing everywhere, soft light, mist, dust.
type Ctx = CanvasRenderingContext2D;

export interface SceneCtx {
  g: Ctx;
  /** seconds into the scene */
  local: number;
  /** scene length in seconds */
  dur: number;
  /** 0..1 progress through the scene */
  p: number;
  /** reduced motion: no shake, no hard flicker */
  calm: boolean;
}

// ---------------------------------------------------------------- timelines
export const T1 = { pushFrom: 3.3, pushTo: 2.55, swayPx: 60, tickSec: 0.5, tickBounce: 0.22 };
export const T2 = { breathHz: 1.5, penSlipEnd: 0.95, moonSweep: [0.0, 1.0] as const };
export const T3 = {
  dimBefore: 0.3, // light level before the flicker
  flickerFrom: 0.18, // progress where the flicker starts
  slamAt: 0.62, // progress of the door slam (matches the doorSlam cue)
  slamLen: 0.03,
  headDipFrom: 0.28, // head anticipation dip starts
  headUpFrom: 0.36, // head rises (overshoot) from here
  headUpTo: 0.62,
  shakeLen: 0.18,
  afterLight: 0.2,
  /** [duration s, light level] pairs, played from flickerFrom */
  flicker: [
    [0.12, 1], [0.05, 0.05], [0.2, 0.8], [0.07, 0.1], [0.04, 1], [0.09, 0.05], [0.3, 0.9], [0.06, 0.05],
    [0.05, 0.7], [0.05, 0.05], [0.22, 1], [0.12, 0.1], [0.04, 0.9], [0.16, 0.05], [0.18, 0.6], [0.08, 0.05],
    [0.2, 0.95], [0.07, 0.1], [0.1, 0.4],
  ] as ReadonlyArray<readonly [number, number]>,
};
export const T4 = { riseFrom: 0, riseTo: 0.55, glowFrom: 0.35, glowTo: 0.65, pushFrom: 0.04, pushTo: 1, pushScale: 1.38 };
export const T5 = { hit: 0.55, shakeLen: 0.5, startScale: 3.2, settleLen: 0.35 };

// ------------------------------------------------------------------ helpers
const TAU = Math.PI * 2;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (x: number, a: number, b: number): number => clamp01((x - a) / (b - a));
const easeOut = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);
const easeIn = (x: number): number => Math.pow(clamp01(x), 3);
const easeInOut = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const easeOutBack = (x: number, k = 1.70158): number => {
  const t = clamp01(x) - 1;
  return 1 + (k + 1) * t * t * t + k * t * t;
};
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const frac = (v: number): number => v - Math.floor(v);
const noise1 = (t: number, seed = 0): number => {
  const i = Math.floor(t);
  return lerp(hash(i + seed * 17), hash(i + 1 + seed * 17), easeInOut(t - i));
};
const mixc = (a: number[], b: number[], t: number): string =>
  `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;

function poly(g: Ctx, pts: ReadonlyArray<readonly [number, number]>): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}
function add(g: Ctx, fn: () => void): void {
  g.save();
  g.globalCompositeOperation = "lighter";
  fn();
  g.restore();
}
function lin(g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

// Cached soft sprites keep glows and mist cheap (60 fps).
const sprites = new Map<string, HTMLCanvasElement | null>();
function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function sprite(rgb: string): HTMLCanvasElement | null {
  const cached = sprites.get(rgb);
  if (cached !== undefined) return cached;
  const c = makeCanvas(128, 128);
  const x = c?.getContext("2d");
  if (c && x) {
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, `rgba(${rgb},1)`);
    gr.addColorStop(0.4, `rgba(${rgb},0.45)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
  }
  sprites.set(rgb, c);
  return c;
}
/** Soft elliptical glow centred on (x,y) with radii rw, rh. */
function soft(g: Ctx, x: number, y: number, rw: number, rh: number, rgb: string, a: number): void {
  if (a <= 0.003) return;
  const s = sprite(rgb);
  if (!s) return;
  const pa = g.globalAlpha;
  g.globalAlpha = pa * Math.min(1, a);
  g.drawImage(s, x - rw, y - rh, rw * 2, rh * 2);
  g.globalAlpha = pa;
}

/** Slow drifting mist blobs along a horizontal band. */
function mist(g: Ctx, t: number, y: number, spread: number, count: number, alpha: number, speed: number, seed: number, camX: number, par: number, rgb = "120,140,190", hh = 70, ww = 420): void {
  for (let i = 0; i < count; i++) {
    const base = hash(i + seed * 13) * 3000;
    const x = frac((base + t * speed * (0.6 + hash(i + seed) * 0.8) - camX * par) / 3000) * 3000 - 1500;
    const yy = y + Math.sin(t * 0.4 + i * 1.7) * spread * 0.5 + (hash(i * 3 + seed) - 0.5) * spread;
    const sz = (0.7 + hash(i * 5 + seed)) * ww;
    soft(g, x, yy, sz, hh * (0.7 + hash(i * 7 + seed) * 0.6), rgb, alpha * (0.65 + 0.35 * Math.sin(t * 0.5 + i)));
  }
}

/** Swirling dust motes inside a box. */
function dust(g: Ctx, t: number, n: number, x0: number, y0: number, x1: number, y1: number, seed: number, alpha: number, rgb: string, size = 1.6, swirl = 1): void {
  const W = x1 - x0;
  const H = y1 - y0;
  for (let i = 0; i < n; i++) {
    const sp = 0.4 + hash(i + seed + 9);
    const x = x0 + frac(hash(i * 3.1 + seed) + t * 0.015 * sp + Math.sin(t * 0.5 * sp + i * 2) * 0.03 * swirl) * W;
    const y = y0 + frac(hash(i * 7.7 + seed + 5) + t * 0.018 * sp + Math.cos(t * 0.45 * sp + i) * 0.03 * swirl) * H;
    const a = alpha * (0.35 + 0.65 * Math.pow(Math.sin(t * 1.3 * sp + i), 2));
    g.fillStyle = `rgba(${rgb},${a})`;
    const r = size * (0.5 + hash(i + 11));
    g.fillRect(x - r / 2, y - r / 2, r, r);
  }
}

function dustInPoly(g: Ctx, pts: ReadonlyArray<readonly [number, number]>, t: number, n: number, seed: number, alpha: number): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  g.save();
  poly(g, pts);
  g.clip();
  add(g, () => dust(g, t, n, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), seed, alpha, "200,220,255", 2.2, 2.2));
  g.restore();
}

// ----------------------------------------------------------------- the room
export interface RoomOpts {
  /** distance to the back wall (smaller = camera closer) */
  d0: number;
  camX: number;
  local: number;
  /** moonlight strength 0..1 */
  moon: number;
  /** ceiling light strength 0..1 */
  lamp: number;
  /** 0 = doors shut, 1 = wide open */
  doorOpen: number;
  clock?: { p: number };
}
const WALL = 1100;
const FLOOR = 300;
const CEIL = -720;
const NEAR = 0.6;
const WORLD_SHIFT0 = 3.3;

function P(o: RoomOpts, X: number, Y: number, d: number): [number, number] {
  return [(X - o.camX) / d, Y / d];
}

export function room(g: Ctx, o: RoomOpts): void {
  const db = o.d0;
  const shift = WORLD_SHIFT0 - db;
  const p = (X: number, Y: number, d: number) => P(o, X, Y, d);
  const [blx, bty] = p(-WALL, CEIL, db);
  const [brx, bby] = p(WALL, FLOOR, db);
  // back wall
  g.fillStyle = lin(g, 0, bty, 0, bby, [[0, "#0d1730"], [0.5, "#0a1124"], [1, "#070b17"]]);
  g.fillRect(blx, bty, brx - blx, bby - bty);
  // side walls (mid layer)
  for (const sx of [-1, 1]) {
    poly(g, [p(sx * WALL, CEIL, db), p(sx * WALL, CEIL, NEAR), p(sx * WALL, FLOOR, NEAR), p(sx * WALL, FLOOR, db)]);
    g.fillStyle = lin(g, p(sx * WALL, 0, db)[0], 0, p(sx * WALL, 0, NEAR)[0], 0, [[0, "#0d1732"], [1, "#03050b"]]);
    g.fill();
  }
  poly(g, [p(-WALL, CEIL, db), p(WALL, CEIL, db), p(WALL, CEIL, NEAR), p(-WALL, CEIL, NEAR)]);
  g.fillStyle = lin(g, 0, bty, 0, -470, [[0, "#080d1c"], [1, "#020308"]]);
  g.fill();
  poly(g, [p(-WALL, FLOOR, db), p(WALL, FLOOR, db), p(WALL, FLOOR, NEAR), p(-WALL, FLOOR, NEAR)]);
  g.fillStyle = lin(g, 0, bby, 0, 470, [[0, "#0d1629"], [1, "#03050a"]]);
  g.fill();
  // floorboards
  g.strokeStyle = "rgba(120,150,220,0.05)";
  g.lineWidth = 1;
  g.beginPath();
  for (let X = -WALL; X <= WALL; X += 220) {
    const a = p(X, FLOOR, db);
    const b = p(X, FLOOR, NEAR);
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
  }
  for (let j = Math.ceil((NEAR + shift) / 0.35); j <= Math.floor((db + shift) / 0.35); j++) {
    const d = j * 0.35 - shift;
    const a = p(-WALL, FLOOR, d);
    const b = p(WALL, FLOOR, d);
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
  }
  g.stroke();

  doorsAndClock(g, o, db);

  // gothic windows, beams and floor light patches
  const moon = o.moon * (0.94 + 0.06 * noise1(o.local * 7, 3));
  const hw = 0.17;
  for (const sx of [-1, 1] as const) {
    const X = sx * WALL;
    for (const D of [1.25, 1.95, 2.65]) {
      const d = D - shift;
      if (d < NEAR + hw + 0.05 || d > db - hw) continue;
      const bl = p(X, -60, d + hw);
      const tl = p(X, -430, d + hw);
      const ap = p(X, -640, d);
      const tr = p(X, -430, d - hw);
      const br = p(X, -60, d - hw);
      const ctl1 = p(X, -560, d + hw * 0.55);
      const ctl2 = p(X, -560, d - hw * 0.55);
      const fade = clamp01((d - NEAR - 0.1) / 0.5);
      g.beginPath();
      g.moveTo(bl[0], bl[1]);
      g.lineTo(tl[0], tl[1]);
      g.quadraticCurveTo(ctl1[0], ctl1[1], ap[0], ap[1]);
      g.quadraticCurveTo(ctl2[0], ctl2[1], tr[0], tr[1]);
      g.lineTo(br[0], br[1]);
      g.closePath();
      g.fillStyle = lin(g, 0, ap[1], 0, bl[1], [[0, `rgba(190,210,255,${0.9 * moon * fade})`], [1, `rgba(90,120,200,${0.55 * moon * fade})`]]);
      g.fill();
      g.strokeStyle = "rgba(2,4,10,0.9)";
      g.lineWidth = Math.max(1, 5 / d);
      g.stroke();
      // mullions
      const mt = p(X, -520, d);
      const mb = p(X, -60, d);
      const tm1 = p(X, -300, d + hw);
      const tm2 = p(X, -300, d - hw);
      g.beginPath();
      g.moveTo(mt[0], mt[1]);
      g.lineTo(mb[0], mb[1]);
      g.moveTo(tm1[0], tm1[1]);
      g.lineTo(tm2[0], tm2[1]);
      g.stroke();
      add(g, () => soft(g, (bl[0] + tr[0]) / 2, (ap[1] + bl[1]) / 2, 240 / d, 300 / d, "120,150,230", 0.3 * moon * fade));
      // volumetric beam and the patch it throws on the floor
      const endX = -sx * 220;
      const f1 = p(endX, FLOOR, d + hw - 0.45);
      const f2 = p(endX, FLOOR, d - hw - 0.45);
      const w1 = p(X, FLOOR, d + hw);
      const w2 = p(X, FLOOR, d - hw);
      const beamPts: Array<[number, number]> = [tl, ap, tr, f2, f1];
      add(g, () => {
        poly(g, beamPts);
        g.fillStyle = lin(g, ap[0], ap[1], (f1[0] + f2[0]) / 2, f1[1], [[0, `rgba(150,180,255,${0.2 * moon * fade})`], [1, `rgba(150,180,255,${0.04 * moon * fade})`]]);
        g.fill();
        poly(g, [w1, w2, f2, f1]);
        g.fillStyle = lin(g, w1[0], 0, f1[0], 0, [[0, `rgba(170,195,255,${0.2 * moon * fade})`], [1, `rgba(170,195,255,${0.05 * moon * fade})`]]);
        g.fill();
      });
      dustInPoly(g, beamPts, o.local, 26, d * 10 + sx, 0.5 * moon * fade);
    }
  }

  // ceiling lights
  for (const D of [1.6, 2.4]) {
    const d = D - shift;
    if (d < NEAR + 0.1 || d > db - 0.1) continue;
    for (const X of [-380, 380]) {
      const a = p(X - 130, CEIL + 25, d);
      const b = p(X + 130, CEIL + 45, d);
      g.fillStyle = `rgba(${Math.round(40 + 215 * o.lamp)},${Math.round(44 + 200 * o.lamp)},${Math.round(56 + 150 * o.lamp)},1)`;
      g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      add(g, () => soft(g, (a[0] + b[0]) / 2, b[1] + 70 / d, 330 / d, 280 / d, "255,236,190", 0.34 * o.lamp));
    }
  }
}

function doorsAndClock(g: Ctx, o: RoomOpts, db: number): void {
  const p = (X: number, Y: number) => P(o, X, Y, db);
  const [dx0, dy0] = p(-190, -160);
  const [dx1, dy1] = p(190, FLOOR);
  const wDoor = dx1 - dx0;
  const cx = (dx0 + dx1) / 2;
  const gap = wDoor * clamp01(o.doorOpen);
  g.fillStyle = "#05070d";
  g.fillRect(dx0 - 7, dy0 - 7, wDoor + 14, dy1 - dy0 + 7);
  if (gap > 0.5) {
    g.fillStyle = lin(g, 0, dy0, 0, dy1, [[0, "rgba(255,240,205,0.95)"], [1, "rgba(255,214,150,0.55)"]]);
    g.fillRect(cx - gap / 2, dy0, gap, dy1 - dy0);
    add(g, () => {
      soft(g, cx, dy1, gap * 2.2, 50, "255,225,170", 0.5 * o.doorOpen);
      soft(g, cx, (dy0 + dy1) / 2, gap * 2, (dy1 - dy0) * 0.9, "255,225,170", 0.18 * o.doorOpen);
    });
  }
  const leaf = (wDoor - gap) / 2;
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? dx0 : dx1 - leaf;
    g.fillStyle = lin(g, x0, 0, x0 + leaf, 0, side < 0 ? [[0, "#1b2646"], [1, "#0a0f1f"]] : [[0, "#0a0f1f"], [1, "#161f3a"]]);
    g.fillRect(x0, dy0, leaf, dy1 - dy0);
    g.strokeStyle = "rgba(120,150,220,0.22)";
    g.lineWidth = 1.2;
    g.strokeRect(x0 + leaf * 0.12, dy0 + (dy1 - dy0) * 0.08, leaf * 0.76, (dy1 - dy0) * 0.36);
    g.strokeRect(x0 + leaf * 0.12, dy0 + (dy1 - dy0) * 0.52, leaf * 0.76, (dy1 - dy0) * 0.38);
    g.fillStyle = "#c8a85a";
    const kx = side < 0 ? x0 + leaf - 5 : x0 + 3;
    g.fillRect(kx, dy0 + (dy1 - dy0) * 0.5, 2.5, 6);
  }
  if (o.clock) {
    const [cxk, cyk] = p(0, -440);
    drawClock(g, cxk, cyk, 250 / db, o.local, o.clock.p);
  }
}

function drawClock(g: Ctx, cx: number, cy: number, r: number, local: number, p: number): void {
  const tickN = Math.floor(local / T1.tickSec);
  const f = (local / T1.tickSec - tickN) / T1.tickBounce;
  const bounce = f < 1 ? easeOutBack(f, 4) : 1; // tick with a small overshoot
  const secAng = (tickN - 1 + bounce) * (Math.PI / 30) * 1.0;
  add(g, () => soft(g, cx, cy, r * 2.2, r * 2.2, "225,195,140", 0.16 + 0.08 * (1 - easeOut(f))));
  g.fillStyle = lin(g, cx - r, cy - r, cx + r, cy + r, [[0, "#9a8556"], [0.5, "#4b3f24"], [1, "#2a2314"]]);
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.fill();
  const face = g.createRadialGradient(cx - r * 0.2, cy - r * 0.3, 0, cx, cy, r * 0.88);
  face.addColorStop(0, "#2a3042");
  face.addColorStop(1, "#0d1019");
  g.fillStyle = face;
  g.beginPath();
  g.arc(cx, cy, r * 0.88, 0, TAU);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,0.5)";
  g.lineWidth = Math.max(1, r * 0.02);
  g.stroke();
  g.strokeStyle = "rgba(230,205,150,0.8)";
  g.beginPath();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const big = i % 5 === 0;
    const r0 = r * (big ? 0.7 : 0.78);
    g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
    g.lineTo(cx + Math.sin(a) * r * 0.84, cy - Math.cos(a) * r * 0.84);
  }
  g.lineWidth = Math.max(0.6, r * 0.018);
  g.stroke();
  g.fillStyle = "rgba(235,215,170,0.85)";
  g.font = `${Math.max(7, r * 0.2)}px Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("XII", cx, cy - r * 0.55);
  g.fillText("III", cx + r * 0.55, cy);
  g.fillText("VI", cx, cy + r * 0.55);
  g.fillText("IX", cx - r * 0.55, cy);
  const hand = (ang: number, len: number, w: number, col: string, tail = 0): void => {
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    g.lineCap = "round";
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = w + 1;
    g.beginPath();
    g.moveTo(cx - dx * tail + 1.5, cy - dy * tail + 1.5);
    g.lineTo(cx + dx * len + 1.5, cy + dy * len + 1.5);
    g.stroke();
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(cx - dx * tail, cy - dy * tail);
    g.lineTo(cx + dx * len, cy + dy * len);
    g.stroke();
  };
  hand(-(1 - p) * 0.05, r * 0.45, Math.max(2, r * 0.07), "#e8dcc0");
  hand(-(1 - easeInOut(p)) * 0.3, r * 0.68, Math.max(1.6, r * 0.045), "#efe4c8"); // minute creeps to twelve
  hand(secAng, r * 0.76, Math.max(1, r * 0.022), "#d85a5a", r * 0.16);
  g.fillStyle = "#d85a5a";
  g.beginPath();
  g.arc(cx, cy, Math.max(2, r * 0.05), 0, TAU);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.07)"; // glass sheen
  g.beginPath();
  g.ellipse(cx - r * 0.22, cy - r * 0.35, r * 0.4, r * 0.18, -0.6, 0, TAU);
  g.fill();
}

const COLS = [-870, -440, 440, 870];
/** Rows of desks in perspective. Draws rows whose distance lies in [dMin, dMax). */
function deskRows(g: Ctx, o: RoomOpts, dMin = 0, dMax = 99, moon = 0.5): void {
  const shift = WORLD_SHIFT0 - o.d0;
  for (let k = 6; k >= 0; k--) {
    const d = 1.3 + k * 0.5 - shift;
    if (d < NEAR + 0.05 || d > o.d0 - 0.2 || d < dMin || d >= dMax) continue;
    const a = clamp01((d - NEAR) / 0.35);
    const h = clamp01((d - 0.8) / 2.6);
    const body = mixc([4, 7, 14], [22, 32, 58], h);
    const topA = mixc([30, 42, 74], [52, 72, 116], h);
    const topB = mixc([14, 20, 38], [28, 40, 70], h);
    g.globalAlpha = a;
    for (const X of COLS) {
      const s = 1 / d;
      const cx = (X - o.camX) * s;
      const fy = FLOOR * s;
      soft(g, cx, fy, 190 * s, 30 * s, "0,0,0", 0.5);
      // chair, a little closer than the desk
      const dc = d - 0.22;
      const sc = 1 / dc;
      const ccx = (X - o.camX + (hash(k * 5 + X) - 0.5) * 50) * sc;
      g.fillStyle = body;
      g.fillRect(ccx - 70 * sc, (FLOOR - 340) * sc, 140 * sc, 150 * sc);
      g.fillRect(ccx - 80 * sc, (FLOOR - 135) * sc, 160 * sc, 22 * sc);
      g.fillRect(ccx - 68 * sc, (FLOOR - 113) * sc, 9 * sc, 113 * sc);
      g.fillRect(ccx + 59 * sc, (FLOOR - 113) * sc, 9 * sc, 113 * sc);
      g.strokeStyle = `rgba(120,150,220,${0.22 * moon})`;
      g.lineWidth = Math.max(0.7, 2 * sc);
      g.beginPath();
      g.moveTo(ccx - 70 * sc, (FLOOR - 340) * sc);
      g.lineTo(ccx + 70 * sc, (FLOOR - 340) * sc);
      g.stroke();
      // desk: legs, panel, perspective top, front lip
      const yTop = (FLOOR - 200) * s;
      g.fillStyle = body;
      g.fillRect(cx - 140 * s, yTop, 11 * s, 200 * s);
      g.fillRect(cx + 129 * s, yTop, 11 * s, 200 * s);
      g.fillRect(cx - 140 * s, yTop, 280 * s, 70 * s);
      const back = 1 / (d + 0.12);
      poly(g, [[cx - 150 * s, yTop], [cx + 150 * s, yTop], [(X + 150 - o.camX) * back, yTop * (s > 0 ? back / s : 1)], [(X - 150 - o.camX) * back, yTop * (back / s)]]);
      g.fillStyle = lin(g, cx - 150 * s, 0, cx + 150 * s, 0, [[0, topA], [1, topB]]);
      g.fill();
      g.fillStyle = body;
      g.fillRect(cx - 150 * s, yTop, 300 * s, 14 * s);
      g.strokeStyle = `rgba(130,165,235,${0.3 * moon})`;
      g.lineWidth = Math.max(0.7, 1.6 * s);
      g.beginPath();
      g.moveTo(cx - 150 * s, yTop);
      g.lineTo(cx + 150 * s, yTop);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

function look(camX: number, d0: number, local: number, moon: number, lamp: number, doorOpen: number, withClock: number | null): RoomOpts {
  return { d0, camX, local, moon, lamp, doorOpen, clock: withClock === null ? undefined : { p: withClock } };
}

// ----------------------------------------------------------------- scene 1
export function drawScene1(c: SceneCtx): void {
  const { g, local, p } = c;
  const e = easeInOut(p);
  const o = look(lerp(-T1.swayPx, T1.swayPx, e), lerp(T1.pushFrom, T1.pushTo, e), local, 0.62, 0, 0, p);
  room(g, o);
  mist(g, local, 150, 80, 9, 0.16, 18, 1, o.camX, 0.2, "110,130,185", 60, 380); // far mist
  deskRows(g, o);
  mist(g, local, 330, 120, 10, 0.2, 28, 2, o.camX, 0.7, "120,140,195", 80, 470); // near mist rolling along the floor
}

// ------------------------------------------------ first-person helpers (scenes 2 and 3)
/** Run `fn` with a canvas blur (skipped where ctx.filter is unsupported). */
function blurred(g: Ctx, px: number, fn: () => void): void {
  g.save();
  if (px > 0.5 && "filter" in g) g.filter = `blur(${px.toFixed(1)}px)`;
  fn();
  g.restore();
}

/** Her desk seen from her seat: wood, a ruled exam paper (no text) and the pen. slip 0..1 slides the pen toward the edge. */
function deskView(g: Ctx, slip: number): void {
  g.fillStyle = lin(g, 0, 40, 0, 470, [[0, "#2b2017"], [1, "#0b0705"]]);
  g.fillRect(-1400, 40, 2800, 900);
  g.strokeStyle = "rgba(255,230,200,0.05)"; // wood grain running away from her
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = -9; i <= 9; i++) {
    g.moveTo(i * 90, 44);
    g.lineTo(i * 230, 500);
  }
  g.stroke();
  g.strokeStyle = "rgba(150,175,235,0.4)"; // moonlit far edge of the desk
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-1400, 40);
  g.lineTo(1400, 40);
  g.stroke();

  // exam paper, in perspective
  const top = 100;
  const bot = 480;
  const halfTop = 450;
  const halfBot = 720;
  const shift = 24;
  const halfAt = (y: number): number => lerp(halfTop, halfBot, (y - top) / (bot - top));
  soft(g, shift + 10, 300, 760, 230, "0,0,0", 0.55);
  poly(g, [[shift - halfTop, top], [shift + halfTop, top], [shift + halfBot, bot], [shift - halfBot, bot]]);
  g.fillStyle = lin(g, 0, top, 0, bot, [[0, "#8d9bbb"], [1, "#d3ddf2"]]);
  g.fill();
  g.strokeStyle = "rgba(20,30,60,0.5)";
  g.lineWidth = 2;
  g.stroke();
  add(g, () => soft(g, -140, 230, 460, 120, "190,215,255", 0.14));
  g.lineCap = "butt";
  for (let i = 0; i < 12; i++) {
    const u = Math.pow((i + 1) / 13, 1.6);
    const y = top + (bot - top) * u;
    const h = halfAt(y);
    g.strokeStyle = `rgba(52,72,125,${0.3 + 0.35 * u})`;
    g.lineWidth = 1 + u * 3;
    g.beginPath();
    g.moveTo(shift - h * 0.94, y);
    g.lineTo(shift + h * 0.94, y);
    g.stroke();
  }
  g.strokeStyle = "rgba(190,60,70,0.55)"; // margin line
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(shift - halfTop * 0.7, top);
  g.lineTo(shift - halfBot * 0.7, bot);
  g.stroke();

  // the pen, slipping toward the right-hand edge of the paper (tip toward her writing, no hand drawn)
  const e = easeInOut(slip);
  const px = lerp(130, 470, e);
  const py = lerp(255, 395, e);
  const ang = Math.PI + lerp(0.45, 0.82, e);
  soft(g, px + 16, py + 22, 230, 22, "0,0,0", 0.5);
  g.save();
  g.translate(px, py);
  g.rotate(ang);
  g.fillStyle = lin(g, 0, -13, 0, 13, [[0, "#3a4672"], [0.45, "#18204a"], [1, "#080b1c"]]);
  g.beginPath();
  g.roundRect(-190, -13, 290, 26, 13);
  g.fill();
  g.fillStyle = lin(g, 0, -12, 0, 12, [[0, "#8e98b4"], [1, "#2a3045"]]); // grip ring
  g.fillRect(60, -13, 30, 26);
  g.fillStyle = "#b9c2d6"; // clip
  g.fillRect(-120, -17, 90, 5);
  g.fillStyle = lin(g, 0, -12, 0, 12, [[0, "#5a6483"], [1, "#171c30"]]);
  poly(g, [[100, -13], [170, -3], [170, 3], [100, 13]]);
  g.fill();
  g.fillStyle = "#07080f";
  poly(g, [[170, -3], [196, 0], [170, 3]]);
  g.fill();
  g.strokeStyle = "rgba(160,185,255,0.6)"; // moon rim along the top edge
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-180, -12);
  g.lineTo(98, -12);
  g.stroke();
  g.restore();
}

/** Two dark lids with soft, curved edges. c: 0 open .. 1 closed (black). */
function eyelids(g: Ctx, c: number): void {
  if (c <= 0.002) return;
  const topY = lerp(-500, 60, c);
  const botY = lerp(500, -60, Math.pow(c, 1.4));
  const bulge = 90 * (1 - 0.4 * c);
  const lid = (y: number, dir: 1 | -1, alpha: number): void => {
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(-1700, dir * -1300);
    g.lineTo(1700, dir * -1300);
    g.lineTo(1700, y);
    g.quadraticCurveTo(0, y + dir * bulge, -1700, y);
    g.closePath();
    g.fill();
  };
  g.save();
  g.fillStyle = "#070304";
  for (const [y, dir] of [[topY, 1], [botY, -1]] as const) {
    for (let k = 8; k >= 1; k--) lid(y + dir * k * 11, dir, 0.11); // soft edge
    lid(y, dir, 1);
  }
  g.restore();
}

// ----------------------------------------------------------------- scene 2
const S2_BLINKS: ReadonlyArray<readonly [number, number]> = [[0.17, 0.055], [0.34, 0.085], [0.5, 0.12], [0.66, 0.17]]; // each blink longer
function s2Closure(p: number): number {
  const base = lerp(0.04, 0.4, easeInOut(seg(p, 0, 0.85))); // the lids droop
  let c = base;
  for (const [s, len] of S2_BLINKS) {
    const q = seg(p, s, s + len);
    if (q > 0 && q < 1) c = Math.max(c, lerp(base, 1, easeInOut(Math.min(1, Math.sin(Math.PI * q) * 1.4))));
  }
  return Math.max(c, easeInOut(seg(p, 0.82, 0.95))); // final close to black
}

export function drawScene2(c: SceneCtx): void {
  const { g, local, p } = c;
  const e = easeInOut(p);
  const lid = s2Closure(p);
  const breath = Math.sin(local * T2.breathHz);
  const o = look(lerp(-20, 20, e), lerp(3.3, 3.0, e), local, 0.5, 0.05, 0, 1);

  // the hall behind, out of focus; it bobs less than the desk
  g.save();
  g.translate(0, breath * 3.5);
  g.rotate(Math.sin(local * T2.breathHz * 0.5) * 0.004);
  blurred(g, 9 + 6 * lid, () => {
    room(g, o);
    deskRows(g, o, 0, 99, 0.4);
    add(g, () => soft(g, 18, -126, 150, 150, "255,225,165", 0.28 + 0.05 * Math.sin(local * 0.9))); // soft glowing clock
    mist(g, local, 190, 70, 8, 0.15, 14, 3, o.camX, 0.3, "100,120,180", 60, 380);
  });
  g.restore();

  // desk, paper and pen
  g.save();
  g.translate(0, breath * 7);
  deskView(g, seg(p, 0, T2.penSlipEnd));
  g.restore();
  add(g, () => dust(g, local, 30, -800, -450, 800, 450, 7, 0.3, "200,215,255", 2));

  // floating zzz
  const env = easeInOut(seg(p, 0.12, 0.3)) * (1 - easeInOut(seg(p, 0.78, 0.9)));
  if (env > 0.01) {
    for (let i = 0; i < 3; i++) {
      const ph = frac(local * 0.32 + i / 3);
      g.save();
      g.globalAlpha = Math.sin(Math.PI * ph) * env * 0.9;
      g.translate(170 + ph * 150 + Math.sin(ph * 6 + i) * 14, 60 - easeOut(ph) * 280);
      g.rotate(-0.2 + Math.sin(local + i) * 0.08);
      const k = 0.8 + easeOut(ph) * 1.3;
      g.scale(k, k);
      g.font = "italic 700 64px Georgia, serif";
      g.textAlign = "center";
      g.fillStyle = "#cfdcff";
      g.shadowColor = "rgba(150,180,255,0.9)";
      g.shadowBlur = 18;
      g.fillText("z", 0, 0);
      g.restore();
    }
  }

  eyelids(g, lid);
}

// ----------------------------------------------------------------- scene 3
function flickerAt(local: number, dur: number): number {
  let t = local - T3.flickerFrom * dur;
  for (const [d, lv] of T3.flicker) {
    if (t < d) return lv;
    t -= d;
  }
  return 1;
}

const S3_OPEN = [0.1, 0.15] as const; // progress: black, then the lids snap open

export function drawScene3(c: SceneCtx): void {
  const { g, local, p, calm, dur } = c;
  const slam = seg(p, T3.slamAt, T3.slamAt + T3.slamLen);
  let light = T3.dimBefore;
  if (p >= T3.flickerFrom && p < T3.slamAt) light = calm ? 0.6 : flickerAt(local, dur);
  else if (p >= T3.slamAt) light = T3.afterLight;
  const since = (p - T3.slamAt) * dur; // seconds since the slam
  let sx = 0;
  let sy = 0;
  if (!calm && p >= T3.slamAt && p < T3.slamAt + T3.shakeLen) {
    const k = easeOut(1 - (p - T3.slamAt) / T3.shakeLen);
    sx = (hash(Math.floor(local * 60)) - 0.5) * 26 * k;
    sy = (hash(Math.floor(local * 60) + 99) - 0.5) * 26 * k;
  }
  const e = easeInOut(p);
  const open = p < T3.slamAt ? 0.34 : Math.max(0, 0.34 * (1 - easeIn(slam))) + (slam >= 1 ? 0.05 * Math.exp(-since * 14) * Math.abs(Math.sin(since * 30)) : 0);
  const o = look(lerp(-20, 20, e), lerp(3.3, 3.0, e), local, 0.45 * (0.4 + 0.6 * light), light, open, 1);
  const focus = 16 * (1 - easeInOut(seg(p, S3_OPEN[0], 0.34))); // the blur pulls into focus
  const jolt = 30 * (1 - easeOut(seg(p, S3_OPEN[0], 0.22))); // head snaps up
  const punch = since > 0 ? easeOut(seg(since, 0, 0.06)) * (1 - easeInOut(seg(since, 0.06, 0.7))) : 0;
  const zoom = 1 + (calm ? 0.05 : 0.16) * punch;
  const breath = Math.sin(local * T2.breathHz);

  g.save();
  g.translate(sx, sy + jolt);
  g.scale(zoom, zoom);
  blurred(g, focus, () => {
    room(g, o);
    deskRows(g, o, 0, 99, 0.4 + 0.6 * light);
    mist(g, local, 190, 70, 8, 0.14, 14, 3, o.camX, 0.3, "100,120,180", 60, 380);
    g.save();
    g.translate(0, breath * 2);
    deskView(g, 1);
    g.restore();
  });
  if (since > 0) flyingPapers(g, since);
  add(g, () => dust(g, local, 40, -800, -450, 800, 450, 7, 0.35, "200,215,255", 2));
  if (since > 0) shakenDust(g, since);
  g.restore();

  // lights dropping out darkens the whole frame
  g.fillStyle = `rgba(0,0,6,${0.5 * (1 - light)})`;
  g.fillRect(-1700, -1000, 3400, 2000);
  if (p >= T3.slamAt && p < T3.slamAt + 0.08) {
    g.fillStyle = `rgba(255,255,255,${0.32 * (1 - easeOut((p - T3.slamAt) / 0.08))})`;
    g.fillRect(-1700, -1000, 3400, 2000);
  }
  eyelids(g, 1 - easeOut(seg(p, S3_OPEN[0], S3_OPEN[1]))); // black, then snap open
}

/** Loose papers rushing out of the desk, growing as they pass the camera. */
function flyingPapers(g: Ctx, since: number): void {
  for (let i = 0; i < 22; i++) {
    const s0 = since - hash(i + 20) * 0.18;
    if (s0 <= 0) continue;
    const life = 1.3 + hash(i) * 0.9;
    const a = clamp01(s0 / life);
    const ang = hash(i + 4) * TAU;
    const reach = easeIn(a);
    const x = Math.cos(ang) * lerp(40, 1100, reach) + Math.sin(s0 * 3 + i) * 16 * a;
    const y = 120 + Math.sin(ang) * lerp(30, 700, reach) - easeOut(a) * 120;
    const sc = lerp(0.35, 3.2, reach);
    const rot = s0 * (2 + hash(i + 5) * 5) * (hash(i) < 0.5 ? -1 : 1);
    g.save();
    g.globalAlpha = (1 - easeIn(seg(a, 0.7, 1))) * 0.95;
    g.translate(x, y);
    g.rotate(rot * 0.6);
    g.scale(sc, sc * Math.max(0.2, Math.abs(Math.cos(rot))));
    g.fillStyle = lin(g, -30, -40, 30, 40, [[0, "#d7e0f4"], [1, "#8d99b8"]]);
    g.fillRect(-30, -40, 60, 80);
    g.strokeStyle = "rgba(40,50,80,0.5)";
    g.lineWidth = 2;
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      g.moveTo(-22, -28 + k * 14);
      g.lineTo(22, -28 + k * 14);
    }
    g.stroke();
    g.restore();
  }
}

function shakenDust(g: Ctx, since: number): void {
  add(g, () => {
    for (let i = 0; i < 90; i++) {
      const a = easeOut(since / (1.5 + hash(i) * 1.5));
      const x = -800 + hash(i + 1) * 1600 + Math.sin(since * 2 + i) * 16 * a;
      const y = -460 + a * (200 + hash(i + 3) * 600);
      g.fillStyle = `rgba(210,222,255,${0.7 * (1 - clamp01(since / 3.2)) * (0.4 + 0.6 * hash(i + 7))})`;
      const r = 1 + hash(i + 5) * 2.4;
      g.fillRect(x, y, r, r);
    }
  });
}
// ----------------------------------------------------------------- scene 4
function drawInvigilator(g: Ctx, t: number, rise: number, glow: number): void {
  const y = (1 - easeInOut(rise)) * 560;
  const sway = Math.sin(t * 0.9);
  g.save();
  g.globalAlpha = easeOut(seg(rise, 0, 0.3));
  g.translate(sway * 7, y);
  g.translate(0, 330);
  g.rotate(sway * 0.035);
  g.translate(0, -330);

  // cold light from below
  add(g, () => {
    soft(g, 0, 300, 420, 160, "110,170,255", 0.4 * rise);
    soft(g, 0, 40, 260, 380, "90,140,230", 0.12 * rise);
  });

  const ripple = (yy: number, k: number): number => Math.sin(t * 2.1 + yy * 0.022) * k * ((yy + 170) / 500);
  const gownEdge = (sx: number, yy: number): number => sx * (72 + 105 * easeInOut((yy + 170) / 500)) + ripple(yy, 11);
  const gown = (): void => {
    g.beginPath();
    for (let yy = -175; yy <= 340; yy += 25) g.lineTo(gownEdge(-1, yy), yy);
    for (let yy = 340; yy >= -175; yy -= 25) g.lineTo(gownEdge(1, yy), yy);
    g.closePath();
  };
  const sleeve = (sx: number): void => {
    g.beginPath();
    g.moveTo(sx * 66, -178);
    g.quadraticCurveTo(sx * 150, -150, sx * 210 + ripple(160, 8) * sx, 190);
    g.lineTo(sx * 150 + ripple(240, 12), 255 + Math.sin(t * 2 + sx) * 6);
    g.lineTo(sx * 98, 270);
    g.quadraticCurveTo(sx * 100, 60, sx * 62, -90);
    g.closePath();
  };
  const body = lin(g, 0, -180, 0, 340, [[0, "#0a0c14"], [0.5, "#080a11"], [1, "rgba(8,10,17,0)"]]);
  for (const sx of [-1, 1]) {
    sleeve(sx);
    g.fillStyle = body;
    g.fill();
  }
  gown();
  g.fillStyle = body;
  g.fill();
  g.save();
  gown();
  g.clip();
  g.fillStyle = lin(g, 0, 60, 0, 340, [[0, "rgba(90,130,200,0)"], [1, "rgba(110,160,230,0.45)"]]);
  g.fillRect(-300, 60, 600, 300);
  g.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    g.strokeStyle = `rgba(70,95,150,${0.08 + 0.05 * Math.sin(t * 1.4 + i)})`;
    g.beginPath();
    g.moveTo((i - 3.5) * 22, -150);
    g.quadraticCurveTo((i - 3.5) * 40 + Math.sin(t * 1.4 + i) * 8, 80, (i - 3.5) * 54 + Math.sin(t * 1.6 + i) * 10, 340);
    g.stroke();
  }
  g.restore();
  // rim light along the gown edges
  g.strokeStyle = "rgba(140,185,255,0.3)";
  g.lineWidth = 2;
  for (const sx of [-1, 1]) {
    sleeve(sx);
    g.stroke();
  }
  // hands
  for (const sx of [-1, 1]) {
    const hx = sx * (140 + ripple(250, 6));
    const hyy = 262 + Math.sin(t * 2 + sx) * 6;
    g.fillStyle = "#9eb0c6";
    g.beginPath();
    g.ellipse(hx, hyy, 14, 20, sx * 0.1, 0, TAU);
    g.fill();
    g.strokeStyle = "#8fa2ba";
    g.lineWidth = 3;
    g.lineCap = "round";
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      g.moveTo(hx - 9 + i * 6, hyy + 12);
      g.lineTo(hx - 11 + i * 7 + Math.sin(t * 1.8 + i) * 2, hyy + 48 + i * 2 - (i === 0 ? 8 : 0));
    }
    g.stroke();
  }
  // collar bands, neck
  g.fillStyle = lin(g, 0, -200, 0, -170, [[0, "#6b788c"], [1, "#b8c8dc"]]);
  g.fillRect(-20, -200, 40, 32);
  g.fillStyle = "#d9e2ee";
  poly(g, [[-18, -178], [-2, -178], [-6, -140], [-22, -146]]);
  g.fill();
  poly(g, [[18, -178], [2, -178], [6, -140], [22, -146]]);
  g.fill();

  // head, lit from below
  const hy = -255;
  g.fillStyle = lin(g, 0, hy - 75, 0, hy + 75, [[0, "#4d5666"], [0.5, "#8896a8"], [1, "#d3e2f3"]]);
  g.beginPath();
  g.ellipse(0, hy, 50, 74, 0, 0, TAU);
  g.fill();
  g.strokeStyle = "rgba(15,20,32,0.5)";
  g.lineWidth = 2;
  g.stroke();
  soft(g, -27, hy + 14, 20, 28, "10,14,24", 0.35);
  soft(g, 27, hy + 14, 20, 28, "10,14,24", 0.35);
  g.strokeStyle = "rgba(20,26,40,0.55)";
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(0, hy - 6);
  g.lineTo(-4, hy + 22);
  g.lineTo(4, hy + 26);
  g.moveTo(-14, hy + 48);
  g.quadraticCurveTo(0, hy + 44, 14, hy + 48);
  g.stroke();
  // glowing eyes behind square glasses
  const pulse = glow * (0.8 + 0.2 * Math.sin(t * 3.2));
  add(g, () => {
    soft(g, -26, hy - 14, 56, 46, "190,235,255", 0.55 * pulse);
    soft(g, 26, hy - 14, 56, 46, "190,235,255", 0.55 * pulse);
  });
  for (const sx of [-1, 1]) {
    const lx = sx < 0 ? -43 : 11;
    g.fillStyle = `rgba(220,248,255,${0.12 + 0.75 * pulse})`;
    g.fillRect(lx, hy - 30, 32, 26);
    g.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * pulse})`;
    g.fillRect(lx + 8, hy - 20, 16, 5);
    g.strokeStyle = "#07090f";
    g.lineWidth = 3.4;
    g.strokeRect(lx, hy - 30, 32, 26);
  }
  g.beginPath();
  g.moveTo(-11, hy - 22);
  g.lineTo(11, hy - 22);
  g.moveTo(-43, hy - 22);
  g.lineTo(-52, hy - 26);
  g.moveTo(43, hy - 22);
  g.lineTo(52, hy - 26);
  g.stroke();
  // mortarboard
  g.fillStyle = "#090b12";
  g.beginPath();
  g.ellipse(0, hy - 62, 46, 15, 0, 0, TAU);
  g.fill();
  g.fillStyle = lin(g, 0, hy - 90, 0, hy - 56, [[0, "#12151f"], [1, "#05060a"]]);
  poly(g, [[-104, hy - 66], [0, hy - 92], [104, hy - 66], [0, hy - 48]]);
  g.fill();
  g.strokeStyle = "rgba(150,190,255,0.5)";
  g.lineWidth = 2;
  g.stroke();
  const tas = Math.sin(t * 1.6) * 5;
  g.strokeStyle = "#a88a3c";
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(0, hy - 70);
  g.lineTo(100, hy - 66);
  g.lineTo(102 + tas, hy - 28);
  g.stroke();
  g.fillStyle = "#c8a24a";
  g.fillRect(98 + tas, hy - 30, 9, 22);
  g.restore();
}

function drawGirlBack(g: Ctx, t: number, tremble: number): void {
  const dx = (Math.sin(t * 38) * 1.6 + Math.sin(t * 23) * 1.2) * tremble;
  const dy = Math.sin(t * 31) * 0.9 * tremble;
  const rim = "rgba(150,200,255,0.55)";
  g.save();
  g.translate(dx, dy);
  // shoulders / blazer
  g.fillStyle = lin(g, -160, 0, 160, 0, [[0, "#1c2848"], [0.5, "#0f1730"], [1, "#1a2646"]]);
  g.beginPath();
  g.moveTo(-160, 240);
  g.lineTo(-160, 44);
  g.quadraticCurveTo(-160, -4, -96, -12);
  g.lineTo(96, -12);
  g.quadraticCurveTo(160, -4, 160, 44);
  g.lineTo(160, 240);
  g.closePath();
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = 3;
  g.stroke();
  // backpack
  g.fillStyle = lin(g, -100, 0, 100, 0, [[0, "#16403a"], [0.5, "#0e2a27"], [1, "#16403a"]]);
  g.beginPath();
  g.roundRect(-98, -2, 196, 240, 36);
  g.fill();
  g.strokeStyle = "rgba(150,200,255,0.4)";
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = "#0a201d";
  g.beginPath();
  g.roundRect(-70, 100, 140, 90, 14);
  g.fill();
  g.strokeStyle = "#0a1f1c";
  g.lineWidth = 9;
  g.beginPath();
  g.arc(0, -2, 26, Math.PI, 0);
  g.stroke();
  // neck, head (from behind), messy ponytail
  g.fillStyle = "#6f5a66";
  g.fillRect(-16, -42, 32, 36);
  g.fillStyle = lin(g, -50, 0, 50, 0, [[0, "#2a1f34"], [0.5, "#150e1a"], [1, "#2a1f34"]]);
  g.beginPath();
  g.ellipse(0, -84, 52, 60, 0, 0, TAU);
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = 2.5;
  g.stroke();
  g.fillStyle = "#6f5a66";
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.ellipse(sx * 51, -80, 6, 11, 0, 0, TAU);
    g.fill();
  }
  const sway = Math.sin(t * 1.3) * 6 + Math.sin(t * 29) * 1.2 * tremble;
  g.lineCap = "round";
  for (const [w, col, off] of [[26, "#150e1a", 0], [12, "#271c2e", -8], [3, rim, -2]] as const) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(8, -128);
    g.bezierCurveTo(44 + sway, -120, 40 + sway * 1.6 + off, -50, 14 + sway * 2 + off, 4);
    g.stroke();
  }
  g.fillStyle = "#b8344a";
  g.beginPath();
  g.ellipse(8, -126, 14, 9, 0.5, 0, TAU);
  g.fill();
  g.strokeStyle = "rgba(190,210,255,0.4)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-14, -140);
  g.quadraticCurveTo(-30, -160, -18, -176);
  g.stroke();
  g.restore();
}

export function drawScene4(c: SceneCtx): void {
  const { g, local, p, calm } = c;
  const push = easeInOut(seg(p, T4.pushFrom, T4.pushTo));
  const rise = seg(p, T4.riseFrom, T4.riseTo);
  const glow = easeInOut(seg(p, T4.glowFrom, T4.glowTo));
  const o = look(lerp(-20, 20, easeInOut(p)), 3.3, local, 0.28, 0, 0, 1);
  g.save();
  const k = lerp(1, T4.pushScale, push);
  g.translate(0, -60 * push);
  g.scale(k, k);
  if (!calm && local > 0.4 && local < 1.0) g.translate((hash(Math.floor(local * 50)) - 0.5) * 8 * (1 - easeOut((local - 0.4) / 0.6)), 0); // sting jolt
  room(g, o);
  mist(g, local, 160, 90, 10, 0.2, 16, 5, o.camX, 0.2, "100,125,185", 70, 400);
  deskRows(g, o, 1.9, 99, 0.3);
  drawInvigilator(g, local, rise, glow);
  mist(g, local, 270, 90, 12, 0.3, 24, 6, o.camX, 0.6, "110,140,200", 80, 440); // gown fades into mist
  deskRows(g, o, 0, 1.9, 0.3);
  add(g, () => dust(g, local, 50, -800, -450, 800, 450, 11, 0.35, "190,210,255", 2));
  mist(g, local, 400, 80, 8, 0.28, 30, 7, o.camX, 1.0, "100,125,185", 80, 500);
  g.restore();
  // the girl, small in the foreground, trembling
  g.save();
  g.translate(-290, 330);
  const gk = 0.72 + 0.04 * push;
  g.scale(gk, gk);
  drawGirlBack(g, local, calm ? 0 : 0.4 + 0.6 * easeIn(p));
  g.restore();
}

// ----------------------------------------------------------------- scene 5
const chalk = new Map<string, HTMLCanvasElement | null>();
const CHALK_W = 1400;
const CHALK_H = 260;
const CHALK_WHITE = "#f4f1e6";
const CHALK_RED = "#9a0f1c";
const SWEEP_SLICES = 28;
function chalkTitle(text: string, color: string): HTMLCanvasElement | null {
  const key = color;
  if (chalk.has(key)) return chalk.get(key) ?? null;
  const c = makeCanvas(CHALK_W, CHALK_H);
  const x = c?.getContext("2d");
  chalk.set(key, c);
  if (!c || !x) return c;
  let size = 150;
  const fontOf = (n: number): string => `900 ${n}px "Chalkduster", "Bradley Hand", "Segoe Print", Impact, "Arial Black", sans-serif`;
  x.font = fontOf(size);
  const w = x.measureText(text).width;
  if (w > 1240) size = Math.floor((size * 1240) / w);
  x.font = fontOf(size);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineJoin = "round";
  const cx = CHALK_W / 2;
  const cy = CHALK_H / 2;
  x.fillStyle = color;
  x.strokeStyle = color;
  for (const [dx, dy, a] of [[0, 0, 0.9], [1.6, -1.2, 0.45], [-1.4, 1.5, 0.4], [0.6, 2, 0.3]] as const) {
    x.globalAlpha = a;
    x.fillText(text, cx + dx, cy + dy);
  }
  x.globalAlpha = 0.5;
  x.lineWidth = 2.2;
  x.strokeText(text, cx + 0.8, cy - 0.8);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "destination-out"; // chalk grain and scuffs
  for (let i = 0; i < 1800; i++) {
    x.fillStyle = `rgba(0,0,0,${0.25 + hash(i + 3) * 0.6})`;
    const r = 0.6 + hash(i + 9) * 2.2;
    x.fillRect(hash(i + 1) * CHALK_W, hash(i + 2) * CHALK_H, r, r);
  }
  x.strokeStyle = "rgba(0,0,0,0.5)";
  x.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const sx = hash(i + 40) * CHALK_W;
    const sy = hash(i + 50) * CHALK_H;
    x.beginPath();
    x.moveTo(sx, sy);
    x.lineTo(sx + 30 + hash(i) * 60, sy - 6 + hash(i + 7) * 12);
    x.stroke();
  }
  x.globalCompositeOperation = "source-over";
  return c;
}

export function drawScene5(c: SceneCtx, title: string): void {
  const { g, local, p, calm } = c;
  const hit = T5.hit;
  const impact = local - hit;
  const e = easeInOut(p);
  g.fillStyle = lin(g, 0, -500, 0, 500, [[0, "#05100f"], [1, "#010404"]]); // dark teal-black
  g.fillRect(-1700, -1000, 3400, 2000);

  // moonbeams, mist and dust
  g.save();
  const k = 1 + 0.04 * e;
  g.scale(k, k);
  add(g, () => {
    for (const [bx, w, a] of [[-420, 120, 0.09], [300, 90, 0.065], [-80, 70, 0.045]] as const) {
      const sway = Math.sin(local * 0.35 + bx) * 20;
      const pts: Array<[number, number]> = [[bx - w + sway, -520], [bx + w + sway, -520], [bx + w * 3 + 200, 520], [bx - w * 1.5 + 200, 520]];
      poly(g, pts);
      g.fillStyle = lin(g, bx, -520, bx + 200, 520, [[0, `rgba(130,200,195,${a})`], [1, "rgba(130,200,195,0)"]]);
      g.fill();
      dustInPoly(g, pts, local, 24, bx, 0.5);
    }
  });
  mist(g, local, 120, 90, 9, 0.16, 12, 8, e * 80, 0.2, "70,130,130", 80, 460);
  mist(g, local, 340, 80, 8, 0.14, 20, 9, e * 80, 0.7, "60,115,120", 80, 520);
  add(g, () => dust(g, local, 70, -850, -480, 850, 480, 11, 0.35, "170,215,215", 1.8, 1));
  g.restore();

  // the title slams in
  g.save();
  const fall = easeIn(seg(local, 0.05, hit));
  let scale = lerp(T5.startScale, 1, fall);
  if (impact > 0) scale = 1 - 0.07 * Math.exp(-impact * 9) * Math.cos(impact * 22); // settle spring
  let tx = 0;
  let ty = -10;
  if (!calm && impact > 0 && impact < T5.shakeLen) {
    const sh = easeOut(1 - impact / T5.shakeLen);
    tx = (hash(Math.floor(local * 50)) - 0.5) * 34 * sh;
    ty += (hash(Math.floor(local * 50) + 3) - 0.5) * 34 * sh;
  }
  const alpha = easeOut(seg(local, 0.05, hit));
  const turn = easeInOut(seg(impact, 0.3, 2.6)); // white to blood red, sweeping left to right
  const pulse = impact > 0 ? Math.sin(Math.PI * easeInOut(seg(impact, 0.6, 2.6))) : 0; // one subtle glow pulse
  g.translate(tx, ty);
  add(g, () => soft(g, 0, 0, 760, 200, mixcStr(turn), 0.18 * clamp01(local / hit) + (impact > 0 ? 0.25 * Math.exp(-impact * 5) : 0) + 0.2 * pulse));
  g.scale(scale, scale);
  g.globalAlpha = alpha;
  const white = chalkTitle(title, CHALK_WHITE);
  const red = chalkTitle(title, CHALK_RED);
  if (white && red) {
    g.drawImage(white, -CHALK_W / 2, -CHALK_H / 2);
    const sw = CHALK_W / SWEEP_SLICES;
    for (let i = 0; i < SWEEP_SLICES; i++) {
      const a = clamp01((turn * 1.3 - i / SWEEP_SLICES) * 4);
      if (a <= 0) continue;
      g.globalAlpha = alpha * a;
      g.drawImage(red, i * sw, 0, sw + 1, CHALK_H, -CHALK_W / 2 + i * sw, -CHALK_H / 2, sw + 1, CHALK_H);
    }
  } else {
    g.font = "900 130px Impact, 'Arial Black', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = mixc([244, 241, 230], [154, 15, 28], turn);
    g.fillText(title, 0, 0);
  }
  g.globalAlpha = 1;
  g.restore();

  // chalk dust bursts from the title on impact
  if (impact > 0) {
    g.save();
    g.translate(tx, ty);
    for (let i = 0; i < 110; i++) {
      const life = 0.8 + hash(i + 2) * 1.2;
      const a = easeOut(impact / life);
      const ang = hash(i + 5) * TAU;
      const sx0 = (hash(i + 7) - 0.5) * 1100;
      const sy0 = (hash(i + 11) - 0.5) * 120;
      const dist = 60 + hash(i + 13) * 260;
      const x = sx0 + Math.cos(ang) * dist * a;
      const y = sy0 + Math.sin(ang) * dist * a * 0.8 + impact * impact * 40;
      const fade = 1 - clamp01(impact / life);
      g.fillStyle = `rgba(244,241,230,${0.7 * fade})`;
      const r = (1 + hash(i + 17) * 3.2) * (1 + a * 0.6);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    g.restore();
    if (impact < 0.14) {
      g.fillStyle = `rgba(255,255,255,${0.4 * (1 - easeOut(impact / 0.14))})`;
      g.fillRect(-1700, -1000, 3400, 2000);
    }
  }

  // faint vignette
  const vg = g.createRadialGradient(0, 0, 300, 0, 0, 1100);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.4)");
  g.fillStyle = vg;
  g.fillRect(-1700, -1000, 3400, 2000);
}

/** "r,g,b" glow colour that follows the title from white to blood red. */
function mixcStr(t: number): string {
  return `${Math.round(lerp(235, 190, t))},${Math.round(lerp(235, 20, t))},${Math.round(lerp(225, 30, t))}`;
}
// ----------------------------------------------------------- final look
let grain: HTMLCanvasElement | null | undefined;
function grainTile(): HTMLCanvasElement | null {
  if (grain !== undefined) return grain;
  const c = makeCanvas(160, 160);
  const x = c?.getContext("2d");
  grain = c;
  if (!c || !x || typeof x.createImageData !== "function") return c;
  const img = x.createImageData(160, 160);
  for (let i = 0; i < 160 * 160; i++) {
    const v = hash(i * 0.37) * 255;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

/** Dark vignette, film grain and a gentle brightness flicker, in screen space. */
export function finalLook(g: Ctx, w: number, h: number, ms: number, calm: boolean): void {
  const fl = noise1(ms / 70, 5);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const r = Math.hypot(w, h) / 2;
  const v = g.createRadialGradient(w / 2, h / 2, r * 0.3, w / 2, h / 2, r * 1.02);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(0.65, "rgba(0,0,6,0.35)");
  v.addColorStop(1, "rgba(0,0,4,0.88)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  const tile = grainTile();
  if (tile) {
    const pat = g.createPattern(tile, "repeat");
    if (pat) {
      const f = Math.floor(ms / 33);
      g.translate(calm ? 0 : hash(f) * 160, calm ? 0 : hash(f + 1) * 160);
      g.globalAlpha = 0.07;
      g.globalCompositeOperation = "overlay";
      g.fillStyle = pat;
      g.fillRect(-160, -160, w + 320, h + 320);
    }
  }
  g.restore();
  if (!calm) {
    g.fillStyle = `rgba(0,0,0,${0.05 * fl})`;
    g.fillRect(0, 0, w, h);
  }
}
