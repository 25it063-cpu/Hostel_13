// scene.ts — floors and walls for the oblique dollhouse view, drawn in code.
// Render layer only: reads room.walls / room size from the engine, never mutates anything.

import type { Room } from "wraith-engine";
import { TILE } from "./physics.js";
import { SQUASH } from "./projection.js";

const C = TILE;
/** Back wall (row 0) height in tiles. */
export const BACK_WALL_TILES = 1.4;
const SIDE_WALL_TILES = 1.1;
const LOW_WALL_TILES = 0.26;
const LOW_WALL_ALPHA = 0.45;
const PLANK_H = 24;
const FLOOR_SCALE = 2; // floor texture resolution multiplier

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** Deterministic 0..1 noise from integers. */
const rnd = (a: number, b = 0, c = 0): number => {
  let h = Math.imul(a + 0x9e3779b1, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x1b873593, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) % 10000) / 10000;
};

/** Per-room hue so each room has its own tint. */
const roomHue = (room: Room): number => 150 + (hash(room.id) % 110);

const wallSet = (room: Room): Set<number> => new Set(room.walls.map((w) => w.row * 1000 + w.col));
const wallSets = new Map<string, Set<number>>();
function walls(room: Room): Set<number> {
  let s = wallSets.get(room.id);
  if (!s) {
    s = wallSet(room);
    wallSets.set(room.id, s);
  }
  return s;
}
export const isWall = (room: Room, col: number, row: number): boolean => walls(room).has(row * 1000 + col);

// --- Floor ------------------------------------------------------------------------

const floorCache = new Map<string, HTMLCanvasElement>();

/** Pre-rendered flat floor (planks, tint, ambient occlusion at walls) in world px. */
export function getFloor(room: Room): HTMLCanvasElement {
  const cached = floorCache.get(room.id);
  if (cached) return cached;
  const W = room.width * C;
  const H = room.height * C;
  const cv = document.createElement("canvas");
  cv.width = W * FLOOR_SCALE;
  cv.height = H * FLOOR_SCALE;
  floorCache.set(room.id, cv);
  const g = cv.getContext("2d");
  if (!g) return cv;
  g.scale(FLOOR_SCALE, FLOOR_SCALE);
  const hue = roomHue(room);

  // planks: long strips with staggered seams and per-plank colour variation
  const strips = Math.ceil(H / PLANK_H);
  for (let i = 0; i < strips; i++) {
    const y = i * PLANK_H;
    const len = C * (1.8 + rnd(i, 1) * 1.2);
    let x = -rnd(i, 2) * len;
    let k = 0;
    while (x < W) {
      const l = 17 + rnd(i, k, 3) * 6;
      g.fillStyle = `hsl(${hue + rnd(i, k, 4) * 14 - 7}, 24%, ${l}%)`;
      g.fillRect(x, y, len, PLANK_H);
      // faint grain streaks
      g.fillStyle = "rgba(255,255,255,0.025)";
      g.fillRect(x + 4, y + 5 + rnd(i, k, 5) * 10, len * (0.3 + rnd(i, k, 6) * 0.5), 1);
      g.fillStyle = "rgba(0,0,0,0.35)"; // seam at the plank end
      g.fillRect(x, y, 1.5, PLANK_H);
      x += len;
      k++;
    }
    g.fillStyle = "rgba(0,0,0,0.4)"; // seam between strips
    g.fillRect(0, y, W, 1.5);
    g.fillStyle = "rgba(255,255,255,0.03)";
    g.fillRect(0, y + 1.5, W, 1);
  }
  // scuffs
  for (let n = 0; n < 160; n++) {
    g.fillStyle = `rgba(0,0,0,${0.04 + rnd(n, 7) * 0.06})`;
    g.fillRect(rnd(n, 8) * W, rnd(n, 9) * H, 6 + rnd(n, 10) * 22, 1 + rnd(n, 11) * 1.5);
  }

  // ambient occlusion: darker next to every wall
  const ao = (x0: number, y0: number, x1: number, y1: number, a: number): void => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(0,0,0,${a})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
  };
  for (let r = 0; r < room.height; r++) {
    for (let c = 0; c < room.width; c++) {
      if (isWall(room, c, r)) continue;
      const x = c * C;
      const y = r * C;
      const d = C * 0.6;
      if (isWall(room, c, r - 1)) { ao(x, y, x, y + d * 1.2, 0.7); g.fillRect(x, y, C, d * 1.2); }
      if (isWall(room, c, r + 1)) { ao(x, y + C, x, y + C - d, 0.5); g.fillRect(x, y + C - d, C, d); }
      if (isWall(room, c - 1, r)) { ao(x, y, x + d, y, 0.55); g.fillRect(x, y, d, C); }
      if (isWall(room, c + 1, r)) { ao(x + C, y, x + C - d, y, 0.55); g.fillRect(x + C - d, y, d, C); }
    }
  }
  // overall darkening toward the room's outer edge
  const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  return cv;
}

/** Draw the floor onto the world transform (projected, squashed). */
export function drawFloor(ctx: CanvasRenderingContext2D, room: Room): void {
  const cv = getFloor(room);
  ctx.save();
  ctx.scale(1, SQUASH);
  ctx.drawImage(cv, 0, 0, room.width * C, room.height * C);
  ctx.restore();
}

// --- Walls ------------------------------------------------------------------------

export interface WallFeature {
  col: number;
  kind: "window" | "clock" | "board";
}

/** Windows, clock and framed board on the back wall (row 0), only on tiles that are walls. */
export function backWallFeatures(room: Room): WallFeature[] {
  const out: WallFeature[] = [];
  const mid = Math.floor(room.width / 2);
  for (let c = 1; c < room.width - 1; c++) {
    if (!isWall(room, c, 0)) continue;
    if (c === mid) out.push({ col: c, kind: "clock" });
    else if (c === mid - 2) out.push({ col: c, kind: "board" });
    else if (c % 3 === 1) out.push({ col: c, kind: "window" });
  }
  return out;
}

/** Floor positions (world px) just below each window where moonlight lands. */
export function windowLightSpots(room: Room): { x: number; y: number }[] {
  return backWallFeatures(room)
    .filter((f) => f.kind === "window")
    .map((f) => ({ x: (f.col + 0.5) * C + 0.35 * C, y: 2.0 * C }));
}

/** Pale moonlight patches on the floor under the windows (additive, floor plane). */
export function drawMoonPatches(ctx: CanvasRenderingContext2D, room: Room): void {
  ctx.save();
  ctx.scale(1, SQUASH);
  ctx.globalCompositeOperation = "lighter";
  for (const f of backWallFeatures(room)) {
    if (f.kind !== "window") continue;
    const x = f.col * C;
    const y0 = C;
    const y1 = 3.0 * C;
    const sk = 0.7 * C;
    const gr = ctx.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, "rgba(150,180,255,0.20)");
    gr.addColorStop(1, "rgba(150,180,255,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(x + 0.2 * C, y0);
    ctx.lineTo(x + 0.8 * C, y0);
    ctx.lineTo(x + 0.8 * C + sk, y1);
    ctx.lineTo(x + 0.2 * C + sk, y1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Smoothed "cut-away" amount per wall tile (0 = full height, 1 = low and faded).
const cut = new Map<string, number>();
let lastCutT = 0;

/** Advance cut-away smoothing once per frame. */
export function stepWallCut(now: number): number {
  const dt = Math.min(0.1, Math.max(0, (now - lastCutT) / 1000));
  lastCutT = now;
  return 1 - Math.exp(-10 * dt);
}

/** Wall tiles on or south of the player's row are cut away so the player is never hidden. */
export function wallTargetCut(row: number, playerRow: number): number {
  return row >= playerRow ? 1 : 0;
}

export interface WallDraw {
  y: number;
  draw: () => void;
}

const tileCache = new Map<string, HTMLCanvasElement>();

/** Static full-height wall tile pre-rendered once (top face, front face, baseboard, frames). */
function cachedTile(room: Room, col: number, row: number, hue: number, feature: WallFeature["kind"] | undefined): HTMLCanvasElement {
  const key = `${room.id}:${col},${row}`;
  let cv = tileCache.get(key);
  if (cv) return cv;
  const H = wallHeight(row, 0);
  cv = document.createElement("canvas");
  cv.width = C * FLOOR_SCALE;
  cv.height = Math.ceil((H + C * SQUASH) * FLOOR_SCALE);
  tileCache.set(key, cv);
  const g = cv.getContext("2d");
  if (!g) return cv;
  g.scale(FLOOR_SCALE, FLOOR_SCALE);
  g.translate(-col * C, -(row * C * SQUASH - H));
  drawWallTile(g, room, col, row, hue, 0, feature);
  return cv;
}

/** Window opening in projected coordinates (back wall). */
function windowRect(col: number): { x: number; y: number; w: number; h: number } {
  const H = BACK_WALL_TILES * C;
  return { x: col * C + 0.17 * C, y: C * SQUASH - H + 0.18 * H, w: 0.66 * C, h: 0.5 * H };
}

/**
 * Live night sky behind a window. Far layers are shifted with the camera so the view
 * through the glass moves slower than the room (parallax).
 */
function drawWindowGlass(g: CanvasRenderingContext2D, col: number, camX: number, roomMidX: number): void {
  const r = windowRect(col);
  const off = camX - roomMidX;
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  const sky = g.createLinearGradient(0, r.y, 0, r.y + r.h);
  sky.addColorStop(0, "#8fa9de");
  sky.addColorStop(1, "#33466f");
  g.fillStyle = sky;
  g.fillRect(r.x, r.y, r.w, r.h);
  // stars (slowest layer)
  g.fillStyle = "rgba(255,255,255,0.7)";
  for (let i = 0; i < 9; i++) {
    const px = r.x + ((rnd(col, i, 1) * r.w * 2 + off * 0.8) % r.w + r.w) % r.w;
    g.fillRect(px, r.y + rnd(col, i, 2) * r.h * 0.5, 1.5, 1.5);
  }
  // moon
  const mx = r.x + r.w * (0.3 + 0.4 * rnd(col, 3, 3)) + r.w * 0.3 * Math.tanh((off * 0.7) / (C * 3));
  g.fillStyle = "#e9efff";
  g.beginPath();
  g.arc(mx, r.y + r.h * 0.28, r.w * 0.11, 0, Math.PI * 2);
  g.fill();
  // distant skyline (medium layer, repeating)
  const P = r.w * 1.7;
  const so = (((off * 0.5) % P) + P) % P;
  g.fillStyle = "#0f1626";
  for (let k = -1; k < 3; k++) {
    for (let b = 0; b < 4; b++) {
      const bx = r.x + k * P + b * (P / 4) - so + P;
      const bh = r.h * (0.22 + 0.22 * rnd(col % 2, b, 4));
      g.fillRect(bx, r.y + r.h - bh, P / 4 - 2, bh);
    }
  }
  g.restore();
  // mullions and glass glow over the sky
  g.fillStyle = "#0b0f18";
  g.fillRect(r.x + r.w / 2 - 1.5, r.y, 3, r.h);
  g.fillRect(r.x, r.y + r.h * 0.5 - 1.5, r.w, 3);
  const glow = g.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, 2, r.x + r.w / 2, r.y + r.h / 2, r.w);
  glow.addColorStop(0, "rgba(170,200,255,0.22)");
  glow.addColorStop(1, "rgba(170,200,255,0)");
  g.fillStyle = glow;
  g.fillRect(col * C, C * SQUASH - BACK_WALL_TILES * C, C, BACK_WALL_TILES * C);
}

/** One drawable per wall tile, depth-keyed by the tile's base y. Coordinates are drawn already projected. */
export function wallDrawables(
  ctx: CanvasRenderingContext2D,
  room: Room,
  playerRow: number,
  smoothing: number,
  camX: number
): WallDraw[] {
  const hue = roomHue(room);
  const feats = new Map(backWallFeatures(room).map((f) => [f.col, f.kind]));
  const mid = (room.width * C) / 2;
  return room.walls.map((w) => {
    const key = `${room.id}:${w.col},${w.row}`;
    const target = wallTargetCut(w.row, playerRow);
    const cur = cut.get(key) ?? target;
    const k = cur + (target - cur) * smoothing;
    cut.set(key, k);
    return {
      y: (w.row + 1) * C,
      draw: () => {
        // The ctx is in projected space here (the drawable is not translated).
        if (k < 0.01) {
          const H = wallHeight(w.row, 0);
          const cv = cachedTile(room, w.col, w.row, hue, feats.get(w.col));
          ctx.drawImage(cv, w.col * C, w.row * C * SQUASH - H, C, H + C * SQUASH);
          if (feats.get(w.col) === "window") drawWindowGlass(ctx, w.col, camX, mid);
        } else {
          drawWallTile(ctx, room, w.col, w.row, hue, k, feats.get(w.col));
        }
      },
    };
  });
}

/** Volumetric light shafts from the windows, with dust motes drifting inside. Drawn above the darkness. */
export function drawLightShafts(ctx: CanvasRenderingContext2D, room: Room, now: number, motion: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const yEnd = 3.0 * C * SQUASH;
  const sk = 0.7 * C;
  for (const f of backWallFeatures(room)) {
    if (f.kind !== "window") continue;
    const r = windowRect(f.col);
    const pulse = motion ? 0.85 + 0.15 * Math.sin(now / 1700 + f.col) : 1;
    const gr = ctx.createLinearGradient(0, r.y, 0, yEnd);
    gr.addColorStop(0, `rgba(150,185,255,${0.2 * pulse})`);
    gr.addColorStop(1, "rgba(150,185,255,0)");
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x + r.w, r.y);
    ctx.lineTo(f.col * C + 0.8 * C + sk, yEnd);
    ctx.lineTo(f.col * C + 0.2 * C + sk, yEnd);
    ctx.closePath();
    ctx.fill();
    // motes inside the shaft
    const t = motion ? now / 1000 : 0;
    for (let i = 0; i < 10; i++) {
      const v = (rnd(f.col, i, 5) + t * (0.015 + rnd(f.col, i, 6) * 0.02)) % 1;
      const u = rnd(f.col, i, 7) + Math.sin(t * 0.7 + i) * 0.04;
      const lx = r.x + u * r.w + (v * (f.col * C + 0.2 * C + sk - r.x));
      const ly = r.y + v * (yEnd - r.y);
      ctx.fillStyle = `rgba(215,230,255,${0.5 * (1 - v) * (0.6 + 0.4 * Math.sin(t * 1.3 + i * 2))})`;
      ctx.beginPath();
      ctx.arc(lx, ly, 1 + rnd(f.col, i, 8) * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Distance fog in projected space: far (north) areas darken and cool. */
export function drawFog(ctx: CanvasRenderingContext2D, room: Room): void {
  const top = -BACK_WALL_TILES * C;
  const bottom = room.height * C * SQUASH;
  const gr = ctx.createLinearGradient(0, top, 0, bottom);
  gr.addColorStop(0, "rgba(14,28,50,0.55)");
  gr.addColorStop(0.35, "rgba(14,28,50,0.2)");
  gr.addColorStop(0.7, "rgba(14,28,50,0)");
  ctx.fillStyle = gr;
  ctx.fillRect(-C, top, room.width * C + 2 * C, bottom - top + C);
}

/**
 * 3D block with top, front and one visible side face, each shaded differently.
 * Coordinates are in the drawable's translated space: `baseY` is the front-bottom edge on
 * the floor, `side` is +1/-1 for the side face facing the camera (0 for none).
 */
export function drawBlock(
  g: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  w: number,
  d: number,
  h: number,
  z: number,
  hue: number,
  sat: number,
  light: number,
  side: number
): void {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const yf = baseY - z - h; // top-front edge
  const yb = baseY - z; // bottom-front edge
  const dd = d * SQUASH;
  const sd = side * Math.min(d * 0.25, 0.2 * C);
  // side face (darkest)
  if (side !== 0) {
    const ex = side > 0 ? x1 : x0;
    g.fillStyle = `hsl(${hue}, ${sat}%, ${light - 9}%)`;
    g.beginPath();
    g.moveTo(ex, yf);
    g.lineTo(ex, yb);
    g.lineTo(ex + sd, yb - dd);
    g.lineTo(ex + sd, yf - dd);
    g.closePath();
    g.fill();
  }
  // front face (mid, darker toward the floor)
  const gr = g.createLinearGradient(0, yf, 0, yb);
  gr.addColorStop(0, `hsl(${hue}, ${sat}%, ${light}%)`);
  gr.addColorStop(1, `hsl(${hue}, ${sat}%, ${light - 6}%)`);
  g.fillStyle = gr;
  g.fillRect(x0, yf, w, h);
  // top face (lightest)
  g.fillStyle = `hsl(${hue}, ${sat}%, ${light + 11}%)`;
  g.beginPath();
  g.moveTo(x0, yf);
  g.lineTo(x1, yf);
  g.lineTo(x1 + sd, yf - dd);
  g.lineTo(x0 + sd, yf - dd);
  g.closePath();
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.12)"; // lit front edge
  g.fillRect(x0, yf, w, 1.5);
}
function wallHeight(row: number, k: number): number {
  const full = (row === 0 ? BACK_WALL_TILES : SIDE_WALL_TILES) * C;
  return full + (LOW_WALL_TILES * C - full) * k;
}

function drawWallTile(
  g: CanvasRenderingContext2D,
  room: Room,
  col: number,
  row: number,
  hue: number,
  k: number,
  feature: WallFeature["kind"] | undefined
): void {
  const H = wallHeight(row, k);
  const x = col * C;
  const yb = (row + 1) * C * SQUASH; // bottom of the front face (on the floor)
  const yf = yb - H; // top edge of the front face = front edge of the top face
  const yt = row * C * SQUASH - H; // back edge of the top face
  const low = k > 0.01;

  g.save();
  g.globalAlpha = 1 - (1 - LOW_WALL_ALPHA) * k;

  // top face
  g.fillStyle = `hsl(${hue}, 18%, ${low ? 30 : 36}%)`;
  g.fillRect(x, yt, C, yf - yt);
  g.fillStyle = "rgba(255,255,255,0.10)";
  g.fillRect(x, yf - 2, C, 2); // lit front lip

  {
    // front face, shaded darker toward the bottom
    const gr = g.createLinearGradient(0, yf, 0, yb);
    gr.addColorStop(0, `hsl(${hue}, 20%, 33%)`);
    gr.addColorStop(1, `hsl(${hue}, 22%, 11%)`);
    g.fillStyle = gr;
    g.fillRect(x, yf, C, H);
    // crown moulding
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.fillRect(x, yf, C, 3);
    // baseboard
    const bh = Math.min(H * 0.16, 0.16 * C);
    g.fillStyle = `hsl(${hue}, 16%, 8%)`;
    g.fillRect(x, yb - bh, C, bh);
    g.fillStyle = "rgba(255,255,255,0.10)";
    g.fillRect(x, yb - bh, C, 1.5);
    // tile seam
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(x, yf, 1, H);
    if (feature && k < 0.02) drawFeature(g, feature, x, yf, H, yb - bh);
  }
  g.restore();
}

function drawFeature(g: CanvasRenderingContext2D, kind: WallFeature["kind"], x: number, fy: number, H: number, floorY: number): void {
  if (kind === "window") {
    const wx = x + 0.17 * C;
    const ww = 0.66 * C;
    const wy = fy + 0.18 * H;
    const wh = 0.5 * H;
    g.fillStyle = "#0b0f18";
    g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    g.fillStyle = "#05070d"; // recess; the live sky is drawn over it each frame
    g.fillRect(wx, wy, ww, wh);
    g.fillStyle = "#1c2232"; // sill
    g.fillRect(wx - 6, wy + wh + 4, ww + 12, 5);
  } else if (kind === "clock") {
    const cx = x + C / 2;
    const cy = fy + 0.4 * H;
    const r = 0.24 * C;
    g.fillStyle = "#1a1410";
    g.beginPath();
    g.arc(cx, cy, r + 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#d8d2bd";
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#1a1410";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx - r * 0.35, cy - r * 0.55);
    g.moveTo(cx, cy);
    g.lineTo(cx + r * 0.7, cy - r * 0.3);
    g.stroke();
  } else {
    const bx = x + 0.08 * C;
    const bw = 0.84 * C;
    const by = fy + 0.24 * H;
    const bh = 0.42 * H;
    g.fillStyle = "#3a2a1a";
    g.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    g.fillStyle = "#15241d";
    g.fillRect(bx, by, bw, bh);
    g.strokeStyle = "rgba(235,235,220,0.55)";
    g.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(bx + 6, by + 8 + i * (bh / 3.4));
      g.lineTo(bx + bw * (0.85 - i * 0.2), by + 8 + i * (bh / 3.4));
      g.stroke();
    }
  }
}
