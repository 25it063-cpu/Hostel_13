// renderer.ts — draws the current room state on a canvas.
// Pure canvas drawing; no DOM listeners, no engine mutations.
// The canvas is expected to be sized (in device pixels) to the browser
// window by main.ts; here we scale the tile size so the whole room fits,
// keep tiles square, centre the room, and leave the rest as background.

import type { GameState, Level, Room } from "wraith-engine";
import { TRANSITION_MS, transitionAlpha } from "./transition.js";

/** Reference tile size the art proportions were designed against. */
const BASE_CELL = 64;

type CachedImage = { img: HTMLImageElement; ok: boolean };
const imageCache = new Map<string, CachedImage>();
let lastDraw: (() => void) | null = null;

/** Lazily load an image; `ok` stays false if it is missing or fails. */
function getImage(url: string): CachedImage {
  let entry = imageCache.get(url);
  if (!entry) {
    const img = new Image();
    const e: CachedImage = { img, ok: false };
    img.onload = () => {
      e.ok = true;
      lastDraw?.();
    };
    img.src = url;
    entry = e;
    imageCache.set(url, entry);
  }
  return entry;
}

const getRoomImage = (id: string): CachedImage => getImage(`/rooms/${id}.png`);

/** Draw a soft dark oval shadow on the floor, centred at (x, y). */
function drawShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number
): void {
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.filter = `blur(${Math.max(1, ry * 0.5)}px)`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
const SPRITE_HEIGHT_TILES = 1.6;
const SLIDE_MS = 120;
const FLOAT_PERIOD_MS = 2400;

const reducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Renderer-only animation state (the engine position changes instantly).
let rafId: number | null = null;
let renderPaused = false;
let slideRoomId: string | null = null;
let slideTarget: { col: number; row: number } | null = null;
let slideFrom = { col: 0, row: 0 };
let slideStart = 0;
let facingLeft = false;

// Room-change fade (renderer only): null when idle.
let transition: { start: number; label: string } | null = null;

/** Begin the 400 ms room-change fade; no-op under reduced motion. */
export function startTransition(roomId: string): void {
  if (reducedMotion()) return;
  transition = {
    start: performance.now(),
    label: roomId.replace(/_/g, " ").toUpperCase(),
  };
}

/** True while the room-change fade is running. */
export function isTransitionActive(): boolean {
  return (
    transition !== null && performance.now() - transition.start < TRANSITION_MS
  );
}

/** Pause/resume the renderer's animation loop (used while the intro video plays). */
export function setRenderPaused(paused: boolean): void {
  renderPaused = paused;
  if (paused && rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}
function ensureLoop(): void {
  if (renderPaused || rafId !== null || (reducedMotion() && !isTransitionActive())) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    lastDraw?.();
  });
}

/** Vertical float offset in px; 0 when reduced motion is requested. */
function floatOffset(now: number, cell: number, phase: number): number {
  if (reducedMotion()) return 0;
  return Math.sin((now / FLOAT_PERIOD_MS) * Math.PI * 2 + phase) * cell * 0.04;
}

/**
 * Draw a sprite ~1.6 tiles tall, centred on the tile, feet on the tile
 * bottom, with a shadow. Returns false if the image is not available.
 */
function drawSprite(
  ctx: CanvasRenderingContext2D,
  url: string,
  cx: number,
  tileBottom: number,
  cell: number,
  bob: number,
  flip: boolean
): boolean {
  const spr = getImage(url);
  if (!spr.ok || spr.img.naturalWidth <= 0) return false;
  const h = cell * SPRITE_HEIGHT_TILES;
  const w = (spr.img.naturalWidth / spr.img.naturalHeight) * h;
  drawShadow(ctx, cx, tileBottom - cell * 0.06, cell * 0.3, cell * 0.08);
  ctx.save();
  ctx.translate(cx, 0);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(spr.img, -w / 2, tileBottom - h + bob, w, h);
  ctx.restore();
  return true;
}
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
  const id = ["byte", "echo"].find((n) => speaker.includes(n)) ?? null;
  if (id && LAUGH_RE.test(dialog.text)) {
    laughId = id;
    laughUntil = now + LAUGH_MS;
  }
}

// --- Dialog portrait (small canvas inside the #dialog box) ---
// Head-and-shoulders crop per character, as fractions of the image width.
const PORTRAIT_CROP: Record<string, { x: number; y: number; s: number }> = {
  byte: { x: 0.2, y: 0.01, s: 0.57 },
  echo: { x: 0.18, y: 0, s: 0.63 },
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
  const id = ["byte", "echo"].find(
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

export function drawRoom(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  level: Level,
  pauseMenu?: PauseMenuView | null,
  dialog?: DialogView | null
): void {
  const room: Room = level.rooms.find((r) => r.id === state.currentRoomId)!;

  // --- HiDPI: work in CSS pixels, backing store already has dpr scale ---
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cssW = ctx.canvas.width / dpr;
  const cssH = ctx.canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // --- fit the room: square tiles, whole room visible, centred ---
  const cell = Math.min(cssW / room.width, cssH / room.height);
  const ox = (cssW - room.width * cell) / 2;
  const oy = (cssH - room.height * cell) / 2;
  const W = room.width * cell;
  const H = room.height * cell;
  ctx.translate(ox, oy);
  lastDraw = () => drawRoom(ctx, state, level, pauseMenu, dialog);

  // --- background (covers the full window, not just the room) ---
  ctx.fillStyle = "#07060d";
  ctx.fillRect(-ox, -oy, cssW, cssH);

  const bg = getRoomImage(room.id);
  const hasImage = bg.ok && bg.img.naturalWidth > 0;

  if (hasImage) {
    // --- room image stretched to the room area, with edge vignette ---
    ctx.drawImage(bg.img, 0, 0, W, H);
    const g = ctx.createRadialGradient(
      W / 2, H / 2, Math.min(W, H) * 0.35,
      W / 2, H / 2, Math.hypot(W, H) / 2
    );
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // --- walls (neon fill with glow) ---
  for (const wall of hasImage ? [] : room.walls) {
    ctx.save();
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = 12 * (cell / BASE_CELL);
    ctx.fillStyle = "#0a1a2a";
    ctx.fillRect(wall.col * cell, wall.row * cell, cell, cell);
    ctx.restore();
  }

  // --- grid lines (subtle) ---
  ctx.strokeStyle = "rgba(0,240,255,0.15)";
  ctx.lineWidth = 1;
  for (let c = 0; c <= (hasImage ? -1 : room.width); c++) {
    ctx.beginPath();
    ctx.moveTo(c * cell + 0.5, 0);
    ctx.lineTo(c * cell + 0.5, H);
    ctx.stroke();
  }
  for (let r = 0; r <= (hasImage ? -1 : room.height); r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * cell + 0.5);
    ctx.lineTo(W, r * cell + 0.5);
    ctx.stroke();
  }

  // --- animation clock / player slide (renderer only) ---
  const now = performance.now();
  const motion = !reducedMotion();
  if (motion) updateLaugh(dialog, now);
  const pos = state.player.position;
  if (slideRoomId !== room.id || !slideTarget) {
    slideFrom = { col: pos.col, row: pos.row };
    slideStart = now - SLIDE_MS;
  } else if (slideTarget.col !== pos.col || slideTarget.row !== pos.row) {
    const t0 = Math.min(1, (now - slideStart) / SLIDE_MS);
    const cur = {
      col: slideFrom.col + (slideTarget.col - slideFrom.col) * t0,
      row: slideFrom.row + (slideTarget.row - slideFrom.row) * t0,
    };
    if (pos.col !== slideTarget.col) facingLeft = pos.col < slideTarget.col;
    slideFrom = motion ? cur : { col: pos.col, row: pos.row };
    slideStart = now;
  }
  slideRoomId = room.id;
  slideTarget = { col: pos.col, row: pos.row };
  const st = motion ? Math.min(1, (now - slideStart) / SLIDE_MS) : 1;
  const e = 1 - (1 - st) * (1 - st);
  const drawCol = slideFrom.col + (pos.col - slideFrom.col) * e;
  const drawRow = slideFrom.row + (pos.row - slideFrom.row) * e;
  if (motion) ensureLoop();

  // --- objects ---
  const roomState = state.roomStates[room.id];
  const removed = roomState?.removedObjectIds ?? [];
  for (const obj of room.objects) {
    if (removed.includes(obj.id)) continue;
    const x = obj.position.col * cell + cell / 2;
    const y = obj.position.row * cell + cell / 2;
    const s = cell / BASE_CELL;
    const tileX = obj.position.col * cell;
    const tileY = obj.position.row * cell;

    if (obj.type === "ghost") {
      const id = (obj as { characterId?: string }).characterId;
      if (id === "byte" || id === "echo") {
        const phase = (obj.position.col * 7 + obj.position.row * 13) % 6;
        if (
          drawSprite(ctx, variantUrl(id, !motion ? null : laughId === id && now < laughUntil ? "laugh" : null), x, tileY + cell, cell, floatOffset(now, cell, phase), false)
        ) {
          continue;
        }
      }
    }

    // shadow on the floor, near the bottom of the tile
    drawShadow(ctx, x, tileY + cell * 0.88, cell * 0.3, cell * 0.08);

    // icon: fit inside the tile, resting on its lower half
    let iconUrl: string | null = null;
    if (obj.type === "door") {
      const locked =
        !!(obj as { lock?: unknown }).lock &&
        !(roomState?.unlockedObjectIds ?? []).includes(obj.id);
      iconUrl = locked ? "/objects/door-locked.png" : "/objects/door-open.png";
    } else if (
      obj.type === "note" ||
      obj.type === "terminal" ||
      obj.type === "item"
    ) {
      iconUrl = `/objects/${obj.type}.png`;
    }
    if (iconUrl) {
      const icon = getImage(iconUrl);
      if (icon.ok && icon.img.naturalWidth > 0) {
        const k = Math.min(
          cell / icon.img.naturalWidth,
          cell / icon.img.naturalHeight
        );
        const w = icon.img.naturalWidth * k;
        const h = icon.img.naturalHeight * k;
        ctx.drawImage(icon.img, x - w / 2, tileY + cell * 0.95 - h, w, h);
        continue;
      }
    }

    ctx.save();
    if (obj.type === "door") {
      // Orange rectangle with glow
      ctx.fillStyle = "#ff6600";
      ctx.fillRect(
        obj.position.col * cell + 8 * s,
        obj.position.row * cell + 8 * s,
        cell - 16 * s,
        cell - 16 * s
      );
    } else if (obj.type === "note") {
      // Yellow circle with glow
      ctx.fillStyle = "#ffff00";
      ctx.beginPath();
      ctx.arc(x, y, cell / 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (obj.type === "item") {
      // Cyan diamond
      ctx.fillStyle = "#00ffcc";
      ctx.beginPath();
      ctx.moveTo(x, y - cell / 4);
      ctx.lineTo(x + cell / 4, y);
      ctx.lineTo(x, y + cell / 4);
      ctx.lineTo(x - cell / 4, y);
      ctx.closePath();
      ctx.fill();
    } else if (obj.type === "ghost") {
      // Purple arc (ghost silhouette)
      ctx.fillStyle = "#aa00ff";
      ctx.beginPath();
      ctx.arc(x, y, cell / 3, Math.PI, 0);
      ctx.lineTo(x + cell / 3, y + cell / 4);
      ctx.lineTo(x + cell / 6, y + cell / 8);
      ctx.lineTo(x, y + cell / 4);
      ctx.lineTo(x - cell / 6, y + cell / 8);
      ctx.lineTo(x - cell / 3, y + cell / 4);
      ctx.closePath();
      ctx.fill();
    } else if (obj.type === "terminal") {
      // Green monitor: filled rect with a darker "screen" inset
      ctx.fillStyle = "#00ff66";
      ctx.fillRect(
        obj.position.col * cell + 10 * s,
        obj.position.row * cell + 10 * s,
        cell - 20 * s,
        cell - 20 * s
      );
      ctx.fillStyle = "#05230f";
      ctx.fillRect(
        obj.position.col * cell + 18 * s,
        obj.position.row * cell + 18 * s,
        cell - 36 * s,
        cell - 36 * s
      );
      ctx.fillStyle = "#7dffb0";
      for (let l = 0; l < 3; l++) {
        ctx.fillRect(
          obj.position.col * cell + 22 * s,
          obj.position.row * cell + 22 * s + l * 8 * s,
          (cell - 44 * s) * (l === 2 ? 0.6 : 1),
          3 * s
        );
      }
    } else {
      // Generic white circle for unknowns
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, cell / 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- player (bright magenta with strong glow) ---
  const px = drawCol * cell + cell / 2;
  const py = drawRow * cell + cell / 2;
  const playerDrawn = drawSprite(
    ctx, variantUrl("player", null), px, drawRow * cell + cell, cell,
    floatOffset(now, cell, 0), facingLeft
  );
  if (!playerDrawn) {
  drawShadow(ctx, px, py + cell * 0.38, cell * 0.3, cell * 0.08);
  ctx.save();
  ctx.shadowColor = "#ff00ff";
  ctx.shadowBlur = 24 * (cell / BASE_CELL);
  ctx.fillStyle = "#ff00ff";
  ctx.beginPath();
  ctx.arc(px, py, cell / 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  }

  // --- room label (top-left corner) ---
  ctx.save();
  ctx.font = `bold ${Math.max(10, 14 * (cell / BASE_CELL))}px monospace`;
  ctx.fillStyle = "rgba(0,240,255,0.6)";
  ctx.fillText(room.id.replace(/_/g, " ").toUpperCase(), 8, 20);
  ctx.restore();

  drawDialogPortrait(dialog, now, motion, cssW, cssH, dpr);

  if (pauseMenu) drawPauseMenu(ctx, pauseMenu, ox, oy, cssW, cssH);
  drawTransition(ctx, now, ox, oy, cssW, cssH);
}

function drawTransition(
  ctx: CanvasRenderingContext2D,
  now: number,
  ox: number,
  oy: number,
  cssW: number,
  cssH: number
): void {
  if (!transition) return;
  const elapsed = now - transition.start;
  if (elapsed >= TRANSITION_MS) {
    transition = null;
    return;
  }
  const alpha = transitionAlpha(elapsed);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#000000";
  ctx.fillRect(-ox, -oy, cssW, cssH);
  ctx.font = `bold ${Math.max(16, Math.min(cssW, cssH) * 0.05)}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ff00ff";
  ctx.fillText(transition.label, cssW / 2 - ox, cssH / 2 - oy);
  ctx.restore();
}
