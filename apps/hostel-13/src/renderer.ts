// renderer.ts — draws the current room state on a canvas.
// Pure canvas drawing; no DOM listeners, no engine mutations.
// The canvas is expected to be sized (in device pixels) to the browser
// window by main.ts; here we scale the tile size so the whole room fits,
// keep tiles square, centre the room, and leave the rest as background.

import type { GameState, Level, Room } from "wraith-engine";

/** Reference tile size the art proportions were designed against. */
const BASE_CELL = 64;

type RoomImage = { img: HTMLImageElement; ok: boolean };
const roomImages = new Map<string, RoomImage>();
let lastDraw: (() => void) | null = null;

/** Lazily load /rooms/<id>.png; `ok` stays false if it is missing. */
function getRoomImage(id: string): RoomImage {
  let entry = roomImages.get(id);
  if (!entry) {
    const img = new Image();
    const e: RoomImage = { img, ok: false };
    img.onload = () => {
      e.ok = true;
      lastDraw?.();
    };
    img.src = `/rooms/${id}.png`;
    entry = e;
    roomImages.set(id, e);
  }
  return entry;
}

export function drawRoom(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  level: Level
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
  lastDraw = () => drawRoom(ctx, state, level);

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

  // --- objects ---
  const roomState = state.roomStates[room.id];
  const removed = roomState?.removedObjectIds ?? [];
  for (const obj of room.objects) {
    if (removed.includes(obj.id)) continue;
    const x = obj.position.col * cell + cell / 2;
    const y = obj.position.row * cell + cell / 2;
    const s = cell / BASE_CELL;
    ctx.save();
    if (obj.type === "door") {
      // Orange rectangle with glow
      ctx.shadowColor = "#ff6600";
      ctx.shadowBlur = 16 * s;
      ctx.fillStyle = "#ff6600";
      ctx.fillRect(
        obj.position.col * cell + 8 * s,
        obj.position.row * cell + 8 * s,
        cell - 16 * s,
        cell - 16 * s
      );
    } else if (obj.type === "note") {
      // Yellow circle with glow
      ctx.shadowColor = "#ffff00";
      ctx.shadowBlur = 10 * s;
      ctx.fillStyle = "#ffff00";
      ctx.beginPath();
      ctx.arc(x, y, cell / 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (obj.type === "item") {
      // Cyan diamond
      ctx.shadowColor = "#00ffcc";
      ctx.shadowBlur = 10 * s;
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
      ctx.shadowColor = "#aa00ff";
      ctx.shadowBlur = 14 * s;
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
      ctx.shadowColor = "#00ff66";
      ctx.shadowBlur = 12 * s;
      ctx.fillStyle = "#00ff66";
      ctx.fillRect(
        obj.position.col * cell + 10 * s,
        obj.position.row * cell + 10 * s,
        cell - 20 * s,
        cell - 20 * s
      );
      ctx.shadowBlur = 0;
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
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 8 * s;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, cell / 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- player (bright magenta with strong glow) ---
  const px = state.player.position.col * cell + cell / 2;
  const py = state.player.position.row * cell + cell / 2;
  ctx.save();
  ctx.shadowColor = "#ff00ff";
  ctx.shadowBlur = 24 * (cell / BASE_CELL);
  ctx.fillStyle = "#ff00ff";
  ctx.beginPath();
  ctx.arc(px, py, cell / 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- room label (top-left corner) ---
  ctx.save();
  ctx.font = `bold ${Math.max(10, 14 * (cell / BASE_CELL))}px monospace`;
  ctx.fillStyle = "rgba(0,240,255,0.6)";
  ctx.fillText(room.id.replace(/_/g, " ").toUpperCase(), 8, 20);
  ctx.restore();
}
