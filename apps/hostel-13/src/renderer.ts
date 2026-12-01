// renderer.ts — draws the current room state on a canvas.
// Pure canvas drawing; no DOM listeners, no engine mutations.

import type { GameState, Level, Room } from "wraith-engine";

const CELL = 64;

export function drawRoom(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  level: Level
): void {
  const room: Room = level.rooms.find((r) => r.id === state.currentRoomId)!;
  const W = room.width * CELL;
  const H = room.height * CELL;

  // --- background ---
  ctx.fillStyle = "#07060d";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  // --- walls (neon fill with glow) ---
  for (const wall of room.walls) {
    ctx.save();
    ctx.shadowColor = "#00f0ff";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#0a1a2a";
    ctx.fillRect(wall.col * CELL, wall.row * CELL, CELL, CELL);
    ctx.restore();
  }

  // --- grid lines (subtle) ---
  ctx.strokeStyle = "rgba(0,240,255,0.15)";
  ctx.lineWidth = 1;
  for (let c = 0; c <= room.width; c++) {
    ctx.beginPath();
    ctx.moveTo(c * CELL + 0.5, 0);
    ctx.lineTo(c * CELL + 0.5, H);
    ctx.stroke();
  }
  for (let r = 0; r <= room.height; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * CELL + 0.5);
    ctx.lineTo(W, r * CELL + 0.5);
    ctx.stroke();
  }

  // --- objects ---
  const roomState = state.roomStates[room.id];
  const removed = roomState?.removedObjectIds ?? [];
  for (const obj of room.objects) {
    if (removed.includes(obj.id)) continue;
    const x = obj.position.col * CELL + CELL / 2;
    const y = obj.position.row * CELL + CELL / 2;
    ctx.save();
    if (obj.type === "door") {
      // Orange rectangle with glow
      ctx.shadowColor = "#ff6600";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#ff6600";
      ctx.fillRect(
        obj.position.col * CELL + 8,
        obj.position.row * CELL + 8,
        CELL - 16,
        CELL - 16
      );
    } else if (obj.type === "note") {
      // Yellow circle with glow
      ctx.shadowColor = "#ffff00";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#ffff00";
      ctx.beginPath();
      ctx.arc(x, y, CELL / 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (obj.type === "item") {
      // Cyan diamond
      ctx.shadowColor = "#00ffcc";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#00ffcc";
      ctx.beginPath();
      ctx.moveTo(x, y - CELL / 4);
      ctx.lineTo(x + CELL / 4, y);
      ctx.lineTo(x, y + CELL / 4);
      ctx.lineTo(x - CELL / 4, y);
      ctx.closePath();
      ctx.fill();
    } else if (obj.type === "ghost") {
      // Purple arc (ghost silhouette)
      ctx.shadowColor = "#aa00ff";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#aa00ff";
      ctx.beginPath();
      ctx.arc(x, y, CELL / 3, Math.PI, 0);
      ctx.lineTo(x + CELL / 3, y + CELL / 4);
      ctx.lineTo(x + CELL / 6, y + CELL / 8);
      ctx.lineTo(x, y + CELL / 4);
      ctx.lineTo(x - CELL / 6, y + CELL / 8);
      ctx.lineTo(x - CELL / 3, y + CELL / 4);
      ctx.closePath();
      ctx.fill();
    } else if (obj.type === "terminal") {
      // Green monitor: filled rect with a darker "screen" inset
      ctx.shadowColor = "#00ff66";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#00ff66";
      ctx.fillRect(
        obj.position.col * CELL + 10,
        obj.position.row * CELL + 10,
        CELL - 20,
        CELL - 20
      );
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#05230f";
      ctx.fillRect(
        obj.position.col * CELL + 18,
        obj.position.row * CELL + 18,
        CELL - 36,
        CELL - 36
      );
      ctx.fillStyle = "#7dffb0";
      for (let l = 0; l < 3; l++) {
        ctx.fillRect(
          obj.position.col * CELL + 22,
          obj.position.row * CELL + 22 + l * 8,
          (CELL - 44) * (l === 2 ? 0.6 : 1),
          3
        );
      }
    } else {
      // Generic white circle for unknowns
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, CELL / 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- player (bright magenta with strong glow) ---
  const px = state.player.position.col * CELL + CELL / 2;
  const py = state.player.position.row * CELL + CELL / 2;
  ctx.save();
  ctx.shadowColor = "#ff00ff";
  ctx.shadowBlur = 24;
  ctx.fillStyle = "#ff00ff";
  ctx.beginPath();
  ctx.arc(px, py, CELL / 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- room label (top-left corner) ---
  ctx.save();
  ctx.font = "bold 14px monospace";
  ctx.fillStyle = "rgba(0,240,255,0.6)";
  ctx.fillText(room.id.replace(/_/g, " ").toUpperCase(), 8, 20);
  ctx.restore();
}
