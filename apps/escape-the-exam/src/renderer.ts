// renderer.ts — draws the current room state on a canvas.
// Pure canvas drawing; no DOM listeners, no engine mutations.
// The canvas is expected to be sized (in device pixels) to the browser
// window by main.ts; here we scale the tile size so the whole room fits,
// keep tiles square, centre the room, and leave the rest as background.

import type { GameState, Level, LevelObject, Room } from "wraith-engine";
import { TRANSITION_MS, transitionAlpha } from "./transition.js";
import * as M from "./moments.js";
import { MAX_SPEED, TILE, type Facing8 } from "./physics.js";
import { viewSize } from "./camera.js";
import {
  type Flashlight,
  type ViewXform,
  drawDarkness,
  drawDust,
  drawGlints,
  drawLightGlow,
  drawVignetteAndGrain,
  lightsForRoom,
} from "./lighting.js";
import type { Puff } from "./fx.js";
import {
  drawBookshelf,
  drawDoor,
  drawGateChains,
  type DoorFx,
  drawFloorLamp,
  drawItemProp,
  drawMonitorArt,
  drawNoteBoard,
  drawPlayerArt,
  drawPrincipalDesk,
  drawTerminal,
  type PropCtx,
} from "./art.js";
import { SQUASH } from "./projection.js";
import { drawForeground } from "./foreground.js";
import {
  BACK_WALL_TILES,
  drawBlock,
  drawFloor,
  drawFog,
  drawLightShafts,
  drawMoonPatches,
  stepWallCut,
  wallDrawables,
  windowLightSpots,
} from "./scene.js";

/** Distance from the player centre down to the feet, in world px. */
const PLAYER_FEET = 24;

type CachedImage = { img: HTMLImageElement; ok: boolean };
const imageCache = new Map<string, CachedImage>();

/** Lazily load an image; `ok` stays false if it is missing or fails. */
function getImage(url: string): CachedImage {
  let entry = imageCache.get(url);
  if (!entry) {
    const img = new Image();
    const e: CachedImage = { img, ok: false };
    img.onload = () => {
      e.ok = true;
    };
    img.src = url;
    entry = e;
    imageCache.set(url, entry);
  }
  return entry;
}


const SPRITE_HEIGHT_TILES = 1.6;
const FLOAT_PERIOD_MS = 2400;

const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draw a soft elliptical floor shadow (radial gradient, cheap enough for every frame). */
function drawShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.45
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.6})`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  // tight dark contact core
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 0.5);
  core.addColorStop(0, `rgba(0,0,0,${Math.min(0.85, alpha * 1.3)})`);
  core.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Subtle depth-of-field: the top and bottom screen edges fall away into cool shadow. */
function drawDepthOfField(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, cssH);
  g.addColorStop(0, "rgba(4,8,16,0.38)");
  g.addColorStop(0.22, "rgba(4,8,16,0)");
  g.addColorStop(0.78, "rgba(4,8,16,0)");
  g.addColorStop(1, "rgba(4,8,16,0.45)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cssW, cssH);
}

// --- Room-entry moments (renderer-side state; main drives it) -------------------------
type DoorEvent = { kind: "shake" | "unlock"; start: number };
const doorEvents = new Map<string, DoorEvent>();
let exitSeq: { start: number; doorId: string | null } | null = null;
let arrival: { start: number; title: string; objective: string; fade: boolean; skippedAt: number | null } | null = null;

/** Locked door rattles with a red flash. */
export function lockShakeFx(doorId: string): void {
  doorEvents.set(doorId, { kind: "shake", start: performance.now() });
}
/** Door unlocked: green flash, door opens slightly, gate chains fall. */
export function unlockFx(doorId: string): void {
  doorEvents.set(doorId, { kind: "unlock", start: performance.now() });
}
/** Start the door-swing, push-in and fade that lead out of a room. */
export function beginDoorExit(doorId: string | null): void {
  exitSeq = { start: performance.now(), doorId };
}
/** Milliseconds into the exit sequence, or null when none is running. */
export function doorExitElapsed(): number | null {
  return exitSeq ? performance.now() - exitSeq.start : null;
}
export function endDoorExit(): void {
  exitSeq = null;
}
/** Start the arrival moment: fade-in (if `fade`), light flicker, title card and objective. */
export function beginArrival(title: string, objective: string, fade: boolean): void {
  arrival = { start: performance.now(), title, objective, fade, skippedAt: null };
}
/** Skip the title card (the player moved). */
export function skipTitleCard(): void {
  if (arrival && arrival.skippedAt === null && performance.now() - arrival.start < M.TITLE_MS) {
    arrival.skippedAt = performance.now() - arrival.start;
  }
}
export function titleCardVisible(): boolean {
  return !!arrival && performance.now() - arrival.start < M.TITLE_MS && arrival.skippedAt === null;
}

function doorFxFor(id: string, hasLock: boolean, unlocked: boolean, now: number, motion: boolean): DoorFx {
  const e = doorEvents.get(id);
  const fx: DoorFx = { open: 0, shakeX: 0, red: 0, green: 0 };
  if (hasLock && unlocked) {
    fx.open = e?.kind === "unlock" && motion ? M.ajarAmount(now - e.start) : M.AJAR;
  }
  if (e?.kind === "shake") {
    if (motion) fx.shakeX = M.lockShakeX(now - e.start);
    fx.red = M.flashAlpha(now - e.start, M.SHAKE_MS);
  } else if (e?.kind === "unlock") {
    fx.green = M.flashAlpha(now - e.start, M.UNLOCK_MS);
  }
  if (exitSeq && exitSeq.doorId === id) fx.open = M.swingAmount(now - exitSeq.start);
  return fx;
}
// Room-change chalk wipe (renderer only): null when idle.
let transition: { start: number; label: string } | null = null;

/** Begin the 400 ms room-change chalk wipe; no-op under reduced motion. */
export function startTransition(roomId: string): void {
  if (reducedMotion()) return;
  transition = {
    start: performance.now(),
    label: roomId.replace(/_/g, " ").toUpperCase(),
  };
}

/** True while the room-change wipe is running. */
export function isTransitionActive(): boolean {
  return (
    transition !== null && performance.now() - transition.start < TRANSITION_MS
  );
}

/** Vertical float offset in px; 0 when reduced motion is requested. */
function floatOffset(now: number, cell: number, phase: number): number {
  if (reducedMotion()) return 0;
  return Math.sin((now / FLOAT_PERIOD_MS) * Math.PI * 2 + phase) * cell * 0.04;
}

/**
 * Draw a sprite ~1.6 tiles tall, centred on cx with its feet at feetY.
 * `sx`/`sy` squash-and-stretch about the feet, `lean` rotates about the feet.
 * Returns false if the image is not available.
 */
function drawSprite(
  ctx: CanvasRenderingContext2D,
  url: string,
  cx: number,
  feetY: number,
  cell: number,
  bob: number,
  flip: boolean,
  shadow = true,
  sx = 1,
  sy = 1,
  lean = 0
): boolean {
  const spr = getImage(url);
  if (!spr.ok || spr.img.naturalWidth <= 0) return false;
  const h = cell * SPRITE_HEIGHT_TILES;
  const w = (spr.img.naturalWidth / spr.img.naturalHeight) * h;
  if (shadow) drawShadow(ctx, cx, feetY - cell * 0.06, cell * 0.3, cell * 0.08);
  ctx.save();
  ctx.translate(cx, feetY);
  if (lean) ctx.rotate(lean);
  ctx.scale(flip ? -sx : sx, sy);
  ctx.drawImage(spr.img, -w / 2, -h + bob, w, h);
  ctx.restore();
  return true;
}
/** Registered ghost characters; sprites live at /characters/<id>-<variant>.png. */
const CHARACTER_IDS = ["invigilator"];

// --- Laugh variant (renderer only) ---
const LAUGH_MS = 600;
const LAUGH_RE = /[!?]|\b(?:ha(?:ha)*|hah|heh(?:eh)*|hehe|lol)\b/i;
let laughLineKey: string | null = null;
let laughId: string | null = null;
let laughUntil = 0;

export interface DialogView {
  speaker?: string;
  text: string;
  lineIndex?: number;
}

/** Variant url if it loaded, otherwise the normal sprite. */
function variantUrl(id: string, variant: "laugh" | null): string {
  if (variant) {
    const v = getImage(`/characters/${id}-${variant}.png`);
    if (v.ok && v.img.naturalWidth > 0) return `/characters/${id}-${variant}.png`;
  }
  return `/characters/${id}-normal.png`;
}

/** Start a laugh swap once per dialog line, for the matching ghost. */
function updateLaugh(dialog: DialogView | null | undefined, now: number): void {
  if (!dialog) {
    laughLineKey = null;
    return;
  }
  const key = `${dialog.speaker ?? ""}|${dialog.lineIndex ?? 0}|${dialog.text}`;
  if (key === laughLineKey) return;
  laughLineKey = key;
  const speaker = (dialog.speaker ?? "").toLowerCase();
  const id = CHARACTER_IDS.find((n) => speaker.includes(n)) ?? null;
  if (id && LAUGH_RE.test(dialog.text)) {
    laughId = id;
    laughUntil = now + LAUGH_MS;
  }
}

// --- Dialog portrait (small canvas inside the #dialog box) ---
// Head-and-shoulders crop per character, as fractions of the image width.
const PORTRAIT_CROP: Record<string, { x: number; y: number; s: number }> = {
  invigilator: { x: 0.2, y: 0.01, s: 0.57 }, // placeholder crop
};
let portraitCanvas: HTMLCanvasElement | null = null;

function clearPortrait(box: HTMLElement): void {
  if (portraitCanvas) portraitCanvas.style.display = "none";
  box.style.paddingLeft = "";
  box.style.minHeight = "";
}

function drawDialogPortrait(
  dialog: DialogView | null | undefined,
  now: number,
  motion: boolean,
  cssW: number,
  cssH: number,
  dpr: number
): void {
  const box = document.getElementById("dialog");
  if (!box) return;
  const id = CHARACTER_IDS.find(
    (n) => (dialog?.speaker ?? "").toLowerCase() === n
  );
  const crop = id ? PORTRAIT_CROP[id] : undefined;
  if (!dialog || !id || !crop) return clearPortrait(box);

  const laughing = motion && laughId === id && now < laughUntil;
  const spr = getImage(variantUrl(id, laughing ? "laugh" : null));
  if (!spr.ok || spr.img.naturalWidth <= 0) return clearPortrait(box);

  // Scale with the window (same base as the box's own font size).
  const fs = Math.max(11, 0.014 * Math.min(cssW, cssH));
  const size = Math.round(
    Math.min(Math.max(56, 0.16 * Math.min(cssW, cssH)), cssW * 0.3, 160)
  );
  if (!portraitCanvas) {
    portraitCanvas = document.createElement("canvas");
    portraitCanvas.setAttribute("aria-hidden", "true");
    portraitCanvas.style.position = "absolute";
    box.appendChild(portraitCanvas);
  }
  const pc = portraitCanvas;
  pc.style.display = "block";
  pc.style.left = `${fs}px`;
  pc.style.top = `${0.8 * fs}px`;
  pc.style.width = `${size}px`;
  pc.style.height = `${size}px`;
  box.style.paddingLeft = `${fs * 2 + size}px`;
  box.style.minHeight = `${size}px`;
  const px = Math.round(size * dpr);
  if (pc.width !== px) {
    pc.width = px;
    pc.height = px;
  }
  const g = pc.getContext("2d");
  if (!g) return clearPortrait(box);
  const nw = spr.img.naturalWidth;
  const side = crop.s * nw;
  g.clearRect(0, 0, px, px);
  g.fillStyle = "#0a1a2a";
  g.fillRect(0, 0, px, px);
  g.drawImage(spr.img, crop.x * nw, crop.y * nw, side, side, 0, 0, px, px);
  g.strokeStyle = "#00f0ff";
  g.lineWidth = Math.max(2, 2 * dpr);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, px - g.lineWidth, px - g.lineWidth);
}

export interface PauseMenuView {
  options: readonly string[];
  selected: number;
}

/** Dim the room and draw the pause menu (Cyber-Haunt palette). Expects the
 *  context translated by (ox, oy), as inside drawRoom. */
function drawPauseMenu(
  ctx: CanvasRenderingContext2D,
  menu: PauseMenuView,
  ox: number,
  oy: number,
  cssW: number,
  cssH: number
): void {
  ctx.save();
  ctx.fillStyle = "rgba(7,6,13,0.75)";
  ctx.fillRect(-ox, -oy, cssW, cssH);

  const u = Math.max(0.6, Math.min(cssW, cssH) / 600);
  const w = 280 * u;
  const rowH = 44 * u;
  const h = 70 * u + menu.options.length * rowH;
  const x = -ox + (cssW - w) / 2;
  const y = -oy + (cssH - h) / 2;

  ctx.shadowColor = "#00f0ff";
  ctx.shadowBlur = 16 * u;
  ctx.fillStyle = "#0a1a2a";
  ctx.fillRect(x, y, w, h);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#00f0ff";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${22 * u}px monospace`;
  ctx.fillStyle = "#ff00ff";
  ctx.fillText("PAUSED", x + w / 2, y + 32 * u);

  ctx.font = `bold ${18 * u}px monospace`;
  menu.options.forEach((label, i) => {
    const cy = y + 70 * u + i * rowH + rowH / 2 - 6 * u;
    if (i === menu.selected) {
      ctx.fillStyle = "rgba(255,0,255,0.2)";
      ctx.fillRect(x + 16 * u, cy - rowH / 2 + 4 * u, w - 32 * u, rowH - 8 * u);
      ctx.strokeStyle = "#ff00ff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 16 * u, cy - rowH / 2 + 4 * u, w - 32 * u, rowH - 8 * u);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`> ${label} <`, x + w / 2, cy);
    } else {
      ctx.fillStyle = "#00f0ff";
      ctx.fillText(label, x + w / 2, cy);
    }
  });
  ctx.restore();
}

/** Everything the renderer needs about the free-moving player and the camera. */
export interface WorldView {
  player: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: Facing8;
    /** Walk-cycle phase in radians. */
    walkPhase: number;
  };
  camera: { x: number; y: number };
  shake: { x: number; y: number };
  /** Id of the object currently highlighted for interaction, or null. */
  targetId: string | null;
  flashlight: { on: boolean; angle: number };
  puffs: Puff[];
  /** The room's Hall Monitor, if it has one. */
  monitor: {
    x: number;
    y: number;
    angle: number;
    state: string;
    suspicion: number;
    cone: { x: number; y: number }[];
  } | null;
  /** Hiding desks in this room, the one the player hides in, and the one in reach. */
  desks: { col: number; row: number }[];
  hiddenDesk: { col: number; row: number } | null;
  deskTarget: { col: number; row: number } | null;
}

/** Desk as 3D blocks (body + top slab); two eyes peek over it while the player hides here. */
function drawDesk(ctx: CanvasRenderingContext2D, col: number, row: number, peek: boolean, side: number): void {
  const cx = (col + 0.5) * TILE;
  const baseY = (row + 0.82) * TILE;
  drawShadow(ctx, cx, baseY - TILE * 0.04, TILE * 0.5, TILE * 0.12, 0.6);
  drawBlock(ctx, cx, baseY, TILE * 0.76, TILE * 0.5, TILE * 0.44, 0, 26, 36, 20, side);
  drawBlock(ctx, cx, baseY + TILE * 0.06, TILE * 0.92, TILE * 0.62, TILE * 0.07, TILE * 0.44, 28, 40, 30, side);
  ctx.fillStyle = "#1a1008"; // drawer handle on the front face
  ctx.fillRect(cx - 10, baseY - TILE * 0.3, 20, 4);
  if (peek) {
    const topY = baseY - TILE * 0.51 - TILE * 0.3 * SQUASH;
    ctx.fillStyle = "#101820";
    ctx.beginPath();
    ctx.arc(cx, topY, 13, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 5, topY - 4, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
/** Hall Monitor: round pale ghost (drawn in code, see art.ts). */
function drawMonitor(
  ctx: CanvasRenderingContext2D,
  m: NonNullable<WorldView["monitor"]>,
  now: number,
  motion: boolean
): void {
  const feetY = m.y + PLAYER_FEET;
  drawShadow(ctx, m.x, feetY, TILE * 0.28, TILE * 0.08, 0.4);
  drawMonitorArt(ctx, {
    x: m.x,
    feetY,
    fx: Math.cos(m.angle),
    fy: Math.sin(m.angle),
    alert: m.state === "chase" || m.suspicion >= 0.5,
    now,
    motion,
  });
}

/** Faint red floor cone showing what the monitor can see. */
function drawVisionCone(
  ctx: CanvasRenderingContext2D,
  m: NonNullable<WorldView["monitor"]>
): void {
  if (m.cone.length < 3 || m.state === "stunned") return;
  const a = m.state === "chase" ? 0.2 : 0.07 + m.suspicion * 0.16;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = `rgba(255,60,60,${a})`;
  ctx.beginPath();
  ctx.moveTo(m.cone[0].x, m.cone[0].y);
  for (let i = 1; i < m.cone.length; i++) ctx.lineTo(m.cone[i].x, m.cone[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** "!" while chasing, "?" while it is making up its mind. */
function drawAlertBubble(
  ctx: CanvasRenderingContext2D,
  m: NonNullable<WorldView["monitor"]>,
  now: number,
  motion: boolean
): void {
  const chase = m.state === "chase";
  if (!chase && m.suspicion < 0.15) return;
  const bob = motion ? Math.sin(now / 130) * 3 : 0;
  ctx.save();
  ctx.font = "bold 44px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.fillStyle = chase ? "#ff3030" : "#ffb000";
  const text = chase ? "!" : "?";
  ctx.strokeText(text, m.x, m.y - 112 + bob);
  ctx.fillText(text, m.x, m.y - 112 + bob);
  ctx.restore();
}

/** Footstep dust puffs: pale circles that grow and fade. */
function drawPuffs(ctx: CanvasRenderingContext2D, puffs: readonly Puff[]): void {
  ctx.save();
  for (const p of puffs) {
    const k = p.age / p.life;
    ctx.fillStyle = `rgba(205,195,175,${0.28 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (1 + k * 1.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const AMBER = "255,176,0";

function pathRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Player: student drawn in code (front, back and side views, see art.ts). */
function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: WorldView["player"],
  aim: { on: boolean; angle: number },
  now: number,
  motion: boolean
): void {
  const feetY = p.y + PLAYER_FEET;
  const speed = Math.hypot(p.vx, p.vy);
  const k = motion ? Math.min(1, speed / MAX_SPEED) : 0;
  const s = Math.abs(Math.sin(p.walkPhase));
  drawShadow(ctx, p.x, feetY, TILE * 0.3 * (1 - 0.1 * s * k), TILE * 0.09, 0.5);
  drawPlayerArt(ctx, {
    x: p.x,
    feetY,
    k,
    phase: p.walkPhase,
    facing: p.facing,
    aim: aim.angle,
    lightOn: aim.on,
    vx: motion ? p.vx / MAX_SPEED : 0,
    now,
    motion,
  });
}

/** Pulsing amber outline around the target tile plus a floating "E" key prompt. */
function drawHighlight(
  ctx: CanvasRenderingContext2D,
  spot: { col: number; row: number; tall: boolean },
  now: number,
  motion: boolean
): void {
  const tx = spot.col * TILE;
  const ty = spot.row * TILE;
  const pulse = motion ? 0.5 + 0.5 * Math.sin(now / 180) : 0.5;
  ctx.save();
  ctx.scale(1, SQUASH);
  ctx.shadowColor = `rgba(${AMBER},0.9)`;
  ctx.shadowBlur = 8 + 12 * pulse;
  ctx.strokeStyle = `rgba(${AMBER},${0.6 + 0.4 * pulse})`;
  ctx.lineWidth = 3 + 2 * pulse;
  pathRoundRect(ctx, tx + 4, ty + 4, TILE - 8, TILE - 8, 10);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(0, (ty + TILE) * (SQUASH - 1)); // prompt floats above the projected base
  const top = spot.tall ? ty + TILE - SPRITE_HEIGHT_TILES * TILE : ty;
  const bob = motion ? Math.sin(now / 300) * 4 : 0;
  const cx = tx + TILE / 2;
  const cy = top - 22 + bob;
  const size = 30;
  ctx.save();
  ctx.shadowColor = `rgba(${AMBER},0.8)`;
  ctx.shadowBlur = 10;
  ctx.fillStyle = "rgba(20,12,0,0.9)";
  pathRoundRect(ctx, cx - size / 2, cy - size / 2, size, size, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgb(${AMBER})`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = `rgb(${AMBER})`;
  ctx.font = "bold 20px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("E", cx, cy + 1);
  ctx.restore();
  ctx.restore();
}

export function drawRoom(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  level: Level,
  pauseMenu: PauseMenuView | null | undefined,
  dialog: DialogView | null | undefined,
  world: WorldView
): void {
  const room: Room = level.rooms.find((r) => r.id === state.currentRoomId)!;

  // --- HiDPI: work in CSS pixels, backing store already has dpr scale ---
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cssW = ctx.canvas.width / dpr;
  const cssH = ctx.canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // --- background (covers the full window) ---
  ctx.fillStyle = "#07060d";
  ctx.fillRect(0, 0, cssW, cssH);

  // --- projected camera: zoom, then camera (+ sway + shake) centred on screen ---
  const push = exitSeq && !reducedMotion() ? M.pushZoom(performance.now() - exitSeq.start) : 1;
  const zoom = viewSize(cssW, cssH).zoom * push;
  const cell = TILE;
  const now = performance.now();
  const motion = !reducedMotion();
  const sway = motion
    ? { x: Math.sin(now / 2900) * 1.6, y: Math.cos(now / 2300) * 1.2 }
    : { x: 0, y: 0 };
  // The camera follows in world space; here it is projected and kept inside the
  // room extent (back wall top .. floor bottom) so no void shows.
  const viewH = cssH / zoom;
  const extTop = -BACK_WALL_TILES * cell;
  const extBottom = room.height * cell * SQUASH;
  const camYp =
    viewH >= extBottom - extTop
      ? (extTop + extBottom) / 2
      : Math.min(Math.max(world.camera.y * SQUASH, extTop + viewH / 2), extBottom - viewH / 2);
  const camX = world.camera.x + world.shake.x + sway.x;
  const camY = camYp + world.shake.y + sway.y;
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  // --- floor (drawn in code), then moonlight patches ---
  drawFloor(ctx, room);
  drawMoonPatches(ctx, room);

  if (motion) updateLaugh(dialog, now);

  // --- depth-sorted by base y: walls, props, characters ---
  const roomState = state.roomStates[room.id];
  const removed = roomState?.removedObjectIds ?? [];
  const unlockedIds = roomState?.unlockedObjectIds ?? [];
  const drawables: { y: number; draw: () => void; raw?: boolean }[] = [];
  const playerRow = Math.floor((world.player.y + PLAYER_FEET) / cell);
  for (const w of wallDrawables(ctx, room, playerRow, stepWallCut(now), camX)) {
    drawables.push({ y: w.y, draw: w.draw, raw: true });
  }
  let target: LevelObject | null = null;
  for (const obj of room.objects) {
    if (removed.includes(obj.id)) continue;
    if (obj.id === world.targetId) target = obj;
    drawables.push({
      y: (obj.position.row + 1) * cell,
      draw: () => drawObject(ctx, obj, roomState, cell, now, motion, camX > (obj.position.col + 0.5) * cell ? 1 : -1, room.id),
    });
  }
  if (room.id === "office") {
    drawables.push({
      y: 3 * cell - cell * 0.1,
      draw: () => drawFloorLamp(ctx, { x: 6.5 * cell, baseY: 2.9 * cell, cell, side: 0, now, motion, id: "lamp" }),
    });
  }
  for (const d of world.desks) {
    const peek = world.hiddenDesk?.col === d.col && world.hiddenDesk?.row === d.row;
    drawables.push({ y: (d.row + 1) * cell, draw: () => drawDesk(ctx, d.col, d.row, peek, camX > (d.col + 0.5) * cell ? 1 : -1) });
  }
  if (world.monitor) {
    const m = world.monitor;
    drawables.push({ y: m.y + PLAYER_FEET, draw: () => drawMonitor(ctx, m, now, motion) });
  }
  if (!world.hiddenDesk) {
    drawables.push({
      y: world.player.y + PLAYER_FEET,
      draw: () => drawPlayer(ctx, world.player, world.flashlight, now, motion),
    });
  }
  drawables.sort((a, b) => a.y - b.y); // stable: walls were pushed first
  for (const d of drawables) {
    ctx.save();
    // Upright things keep their shape; only their base moves onto the squashed floor.
    if (!d.raw) ctx.translate(0, d.y * (SQUASH - 1));
    d.draw();
    ctx.restore();
  }
  drawFog(ctx, room);
  ctx.save();
  ctx.scale(1, SQUASH);
  drawPuffs(ctx, world.puffs);
  ctx.restore();
  ctx.restore();

  // --- cold, desaturated grade; warmth comes back only from lamps and the flashlight ---
  ctx.save();
  ctx.globalCompositeOperation = "saturation";
  ctx.fillStyle = "rgba(128,128,128,0.45)";
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(30,58,100,0.12)";
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.restore();
  // --- atmosphere: darkness with flashlight cone, ambient circle and prop lights ---
  const view: ViewXform = {
    zoom,
    ox: cssW / 2 - camX * zoom,
    oy: cssH / 2 - camY * zoom,
    sq: SQUASH,
  };
  const fl: Flashlight = {
    on: world.flashlight.on,
    x: world.player.x,
    y: world.player.y + 8, // on the floor plane, under the torso
    angle: world.flashlight.angle,
  };
  const lights = lightsForRoom(room);
  for (const s of windowLightSpots(room)) {
    lights.push({ x: s.x, y: s.y, r: 1.9 * TILE, color: [140, 175, 255], intensity: 0.5, phase: s.x * 0.013 });
  }
  if (world.monitor) {
    // The monitor's lantern lets you spot it in the dark.
    lights.push({
      x: world.monitor.x,
      y: world.monitor.y - 20,
      r: 1.7 * TILE,
      color: [150, 210, 255],
      intensity: 0.55,
      phase: 4.2,
    });
  }
  drawDarkness(ctx, cssW, cssH, dpr, view, fl, lights, now, motion);
  drawLightGlow(ctx, view, fl, lights, now, motion);

  // Dust in the beam, glints on hidden interactables and the interaction prompt sit above the darkness.
  const drawLightShaftsLayer = (): void => {
    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(zoom, zoom);
    drawLightShafts(ctx, room, now, motion);
    ctx.restore();
  };
  ctx.save();
  ctx.translate(view.ox, view.oy);
  ctx.scale(zoom, zoom);
  // Floor-plane effects are squashed; upright prompts are placed from their projected base.
  ctx.save();
  ctx.scale(1, SQUASH);
  drawDust(ctx, { x: camX, y: camY / SQUASH }, { w: cssW / zoom, h: cssH / zoom / SQUASH }, fl, lights, now, motion);
  drawGlints(ctx, room, removed, unlockedIds, fl, lights, now, motion);
  if (world.monitor) drawVisionCone(ctx, world.monitor);
  ctx.restore();
  if (world.monitor) {
    ctx.save();
    ctx.translate(0, world.monitor.y * (SQUASH - 1));
    drawAlertBubble(ctx, world.monitor, now, motion);
    ctx.restore();
  }
  if (target) drawHighlight(ctx, { col: target.position.col, row: target.position.row, tall: target.type === "ghost" }, now, motion);
  else if (world.deskTarget) drawHighlight(ctx, { ...world.deskTarget, tall: false }, now, motion);
  ctx.restore();

  drawLightShaftsLayer();
  drawForeground(ctx, room.id, cssW, cssH, camX, (room.width * cell) / 2, zoom);
  drawDepthOfField(ctx, cssW, cssH);
  drawVignetteAndGrain(ctx, cssW, cssH, motion);
  if (arrival && motion) {
    const dark = 1 - M.flickerLevel(now - arrival.start - 150); // lights flicker on
    if (dark > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dark * 0.92})`;
      ctx.fillRect(0, 0, cssW, cssH);
    }
  }

  // --- screen-space HUD ---
  ctx.save();
  ctx.font = "bold 14px monospace";
  ctx.fillStyle = "rgba(0,240,255,0.6)";
  ctx.fillText(room.id.replace(/_/g, " ").toUpperCase(), 8, 20);
  ctx.restore();

  drawDialogPortrait(dialog, now, motion, cssW, cssH, dpr);

  if (pauseMenu) drawPauseMenu(ctx, pauseMenu, 0, 0, cssW, cssH);
  drawTransition(ctx, now, cssW, cssH);
  drawEntryMoments(ctx, now, cssW, cssH, room.id);
}

/** One room object (world space, tile size = cell). */
function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: LevelObject,
  roomState: GameState["roomStates"][string] | undefined,
  cell: number,
  now: number,
  motion: boolean,
  side: number,
  roomId: string
): void {
  const x = obj.position.col * cell + cell / 2;
  const y = obj.position.row * cell + cell / 2;
  const tileY = obj.position.row * cell;

  if (obj.type === "ghost") {
    const id = (obj as { characterId?: string }).characterId;
    if (id && CHARACTER_IDS.includes(id)) {
      const phase = (obj.position.col * 7 + obj.position.row * 13) % 6;
      if (
        drawSprite(
          ctx,
          variantUrl(id, !motion ? null : laughId === id && now < laughUntil ? "laugh" : null),
          x, tileY + cell, cell, floatOffset(now, cell, phase), false
        )
      ) {
        return;
      }
    }
  }

  const baseY = tileY + cell * 0.9;
  const p: PropCtx = { x, baseY, cell, side, now, motion, id: obj.id };
  if (obj.type === "door" || obj.type === "note" || obj.type === "terminal" || obj.type === "item") {
    drawShadow(ctx, x, tileY + cell * 0.88, cell * 0.4, cell * 0.09, 0.5);
    if (obj.type === "door") {
      const hasLock = !!(obj as { lock?: unknown }).lock;
      const isOpen = (roomState?.unlockedObjectIds ?? []).includes(obj.id);
      drawDoor(ctx, p, hasLock, isOpen, doorFxFor(obj.id, hasLock, isOpen, now, motion));
      if (obj.id === "door_gate") {
        const ev = doorEvents.get(obj.id);
        if (!isOpen) drawGateChains(ctx, p, 0);
        else if (ev?.kind === "unlock" && motion && now - ev.start < M.CHAIN_FALL_MS) {
          drawGateChains(ctx, p, (now - ev.start) / M.CHAIN_FALL_MS);
        }
      }
    } else if (obj.type === "terminal") drawTerminal(ctx, p);
    else if (obj.type === "item") drawItemProp(ctx, p);
    else if (roomId === "library") drawBookshelf(ctx, p);
    else if (roomId === "office") drawPrincipalDesk(ctx, p);
    else drawNoteBoard(ctx, p);
    return;
  }

  // unknown object type: simple marker
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x, y, cell / 5, 0, Math.PI * 2);
  ctx.fill();
}

/** Chalk wipe: a chalkboard panel retreats left-to-right with a ragged chalk edge. */
function drawTransition(
  ctx: CanvasRenderingContext2D,
  now: number,
  cssW: number,
  cssH: number
): void {
  if (!transition) return;
  const elapsed = now - transition.start;
  if (elapsed >= TRANSITION_MS) {
    transition = null;
    return;
  }
  const t = elapsed / TRANSITION_MS;
  const eased = t * t * (3 - 2 * t);
  const margin = 40;
  const edge = -margin + eased * (cssW + margin * 2);
  const step = 20;
  const jag = (y: number): number =>
    edge + Math.sin(y * 0.09) * 14 + Math.sin(y * 0.31 + 1.7) * 6;

  const cover = (): void => {
    ctx.beginPath();
    ctx.moveTo(cssW, 0);
    ctx.lineTo(jag(0), 0);
    for (let y = step; y <= cssH + step; y += step) ctx.lineTo(jag(y), y);
    ctx.lineTo(cssW, cssH + step);
    ctx.closePath();
  };

  ctx.save();
  cover();
  ctx.fillStyle = "#14231d";
  ctx.fill();
  ctx.save();
  ctx.clip();
  // faint chalk dust streaks
  ctx.strokeStyle = "rgba(240,238,225,0.06)";
  ctx.lineWidth = 18;
  for (let y = 30; y < cssH; y += 70) {
    ctx.beginPath();
    ctx.moveTo(0, y + Math.sin(y) * 10);
    ctx.lineTo(cssW, y + 24 + Math.cos(y) * 10);
    ctx.stroke();
  }
  ctx.font = `bold ${Math.max(16, Math.min(cssW, cssH) * 0.05)}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = `rgba(240,238,225,${0.4 + 0.6 * transitionAlpha(elapsed)})`;
  ctx.fillText(transition.label, cssW / 2, cssH / 2);
  ctx.restore();
  // bright chalk line along the ragged edge
  ctx.strokeStyle = "rgba(245,243,230,0.85)";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(jag(0), 0);
  for (let y = step; y <= cssH + step; y += step) ctx.lineTo(jag(y), y);
  ctx.stroke();
  ctx.restore();
}



/** Door-exit / arrival fade, then the chalk title card with the objective. */
function drawEntryMoments(
  ctx: CanvasRenderingContext2D,
  now: number,
  cssW: number,
  cssH: number,
  roomId: string
): void {
  let black = 0;
  if (exitSeq) black = M.fadeOutAlpha(now - exitSeq.start);
  else if (arrival?.fade) black = M.fadeInAlpha(now - arrival.start);
  if (black > 0) {
    ctx.fillStyle = `rgba(0,0,0,${black})`;
    ctx.fillRect(0, 0, cssW, cssH);
  }
  if (!arrival) return;
  const ms = now - arrival.start;
  if (ms >= M.TITLE_MS) {
    arrival = null;
    return;
  }
  const a = M.titleAlpha(ms, arrival.skippedAt);
  if (a <= 0) return;
  const unit = Math.min(cssW, cssH);
  const titleSize = Math.max(18, unit * 0.06);
  const objSize = Math.max(12, unit * 0.026);
  const w = Math.min(cssW * 0.9, Math.max(titleSize * arrival.title.length * 0.62, objSize * arrival.objective.length * 0.6) + 80);
  const h = titleSize + (arrival.objective ? objSize * 2.6 : 0) + 56;
  const x = (cssW - w) / 2;
  const y = cssH * 0.3 - h / 2;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(20,35,29,0.78)"; // slate
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(240,238,225,0.7)"; // wobbly chalk frame
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  const seed = roomId.length;
  for (let i = 0; i <= 24; i++) {
    const px = x + (w * i) / 24;
    const wob = Math.sin(i * 1.7 + seed) * 1.6;
    if (i === 0) ctx.moveTo(px, y + wob);
    else ctx.lineTo(px, y + wob);
  }
  for (let i = 0; i <= 8; i++) ctx.lineTo(x + w + Math.sin(i * 2.1) * 1.6, y + (h * i) / 8);
  for (let i = 24; i >= 0; i--) ctx.lineTo(x + (w * i) / 24, y + h + Math.sin(i * 1.3 + 2) * 1.6);
  for (let i = 8; i >= 0; i--) ctx.lineTo(x + Math.sin(i * 1.9) * 1.6, y + (h * i) / 8);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${titleSize}px "Comic Sans MS", "Segoe Print", monospace`;
  // chalk: a faint offset ghost under the main stroke
  ctx.fillStyle = "rgba(240,238,225,0.35)";
  ctx.fillText(arrival.title, cssW / 2 + 1.5, y + 20 + titleSize / 2 + 1.5);
  ctx.fillStyle = "rgba(245,243,230,0.95)";
  ctx.fillText(arrival.title, cssW / 2, y + 20 + titleSize / 2);
  if (arrival.objective) {
    ctx.font = `${objSize}px "Comic Sans MS", "Segoe Print", monospace`;
    ctx.fillStyle = "rgba(255,226,140,0.92)";
    ctx.fillText(arrival.objective, cssW / 2, y + 20 + titleSize + objSize * 1.6, w - 40);
  }
  ctx.restore();
}