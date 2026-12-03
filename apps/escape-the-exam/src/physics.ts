// physics.ts — pure free-movement maths for Escape the Exam (no DOM, no engine calls).
// World units are pixels. World position of tile (col,row) centre = ((col+.5)*TILE, (row+.5)*TILE).

import type { DoorObject, GameState, Level, LevelObject, Room } from "wraith-engine";

export const TILE = 96;
export const MAX_SPEED = 180; // px/s
export const ACCEL = 1100; // px/s² toward the wanted velocity
export const FRICTION = 1300; // px/s² when no input
export const PLAYER_RADIUS = 26; // px
export const INTERACT_RANGE = 1.3 * TILE;

export interface Vec {
  x: number;
  y: number;
}

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Input {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

/** World-space centre of a tile. */
export const tileCenter = (col: number, row: number): Vec => ({
  x: (col + 0.5) * TILE,
  y: (row + 0.5) * TILE,
});

/** Tile under a world position. */
export const tileAt = (x: number, y: number): { col: number; row: number } => ({
  col: Math.floor(x / TILE),
  row: Math.floor(y / TILE),
});

/** Wanted direction from held keys: 8 directions, diagonals normalised to length 1. */
export function inputVector(i: Input): Vec {
  const x = (i.right ? 1 : 0) - (i.left ? 1 : 0);
  const y = (i.down ? 1 : 0) - (i.up ? 1 : 0);
  if (x !== 0 && y !== 0) return { x: x * Math.SQRT1_2, y: y * Math.SQRT1_2 };
  return { x, y };
}

/** Accelerate toward the wanted velocity, or apply friction when there is no input. */
export function updateVelocity(b: Body, dir: Vec, dt: number): void {
  if (dir.x !== 0 || dir.y !== 0) {
    const tx = dir.x * MAX_SPEED;
    const ty = dir.y * MAX_SPEED;
    const dx = tx - b.vx;
    const dy = ty - b.vy;
    const d = Math.hypot(dx, dy);
    const step = ACCEL * dt;
    if (d <= step) {
      b.vx = tx;
      b.vy = ty;
    } else {
      b.vx += (dx / d) * step;
      b.vy += (dy / d) * step;
    }
  } else {
    const s = Math.hypot(b.vx, b.vy);
    const drop = FRICTION * dt;
    if (s <= drop) {
      b.vx = 0;
      b.vy = 0;
    } else {
      b.vx -= (b.vx / s) * drop;
      b.vy -= (b.vy / s) * drop;
    }
  }
}

// --- Solid grid ---------------------------------------------------------------

export interface SolidGrid {
  width: number;
  height: number;
  solid: boolean[];
}

/** Mirrors the engine's solidity rule: only locked, still-locked doors block; every other object blocks. */
export function isObjectSolid(obj: LevelObject, unlockedIds: readonly string[]): boolean {
  if (obj.type === "door") {
    const door = obj as DoorObject;
    return !!door.lock && !unlockedIds.includes(door.id);
  }
  return true;
}

/** Solid tiles of a room: walls, solid objects and any extra tiles (the hiding desks). */
export function buildSolidGrid(
  room: Room,
  state: GameState,
  extra: readonly { col: number; row: number }[] = []
): SolidGrid {
  const solid = new Array<boolean>(room.width * room.height).fill(false);
  for (const w of room.walls) {
    if (w.col >= 0 && w.col < room.width && w.row >= 0 && w.row < room.height) {
      solid[w.row * room.width + w.col] = true;
    }
  }
  const rs = state.roomStates[room.id];
  const removed = rs?.removedObjectIds ?? [];
  const unlocked = rs?.unlockedObjectIds ?? [];
  for (const o of room.objects) {
    if (removed.includes(o.id) || !isObjectSolid(o, unlocked)) continue;
    const { col, row } = o.position;
    if (col >= 0 && col < room.width && row >= 0 && row < room.height) {
      solid[row * room.width + col] = true;
    }
  }
  for (const t of extra) {
    if (t.col >= 0 && t.col < room.width && t.row >= 0 && t.row < room.height) {
      solid[t.row * room.width + t.col] = true;
    }
  }
  return { width: room.width, height: room.height, solid };
}

const isSolidAt = (g: SolidGrid, col: number, row: number): boolean =>
  col < 0 || row < 0 || col >= g.width || row >= g.height || g.solid[row * g.width + col];

/** Push a circle out of every solid tile it overlaps (minimum translation). Returns true if moved. */
export function resolveCircle(b: Body, grid: SolidGrid, r = PLAYER_RADIUS): boolean {
  let moved = false;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    const c0 = Math.floor((b.x - r) / TILE);
    const c1 = Math.floor((b.x + r) / TILE);
    const r0 = Math.floor((b.y - r) / TILE);
    const r1 = Math.floor((b.y + r) / TILE);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        if (!isSolidAt(grid, col, row)) continue;
        const minX = col * TILE;
        const minY = row * TILE;
        const cx = Math.max(minX, Math.min(b.x, minX + TILE));
        const cy = Math.max(minY, Math.min(b.y, minY + TILE));
        let dx = b.x - cx;
        let dy = b.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          const push = r - d;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        } else {
          // Centre inside the tile: leave through the nearest face.
          dx = b.x - (minX + TILE / 2);
          dy = b.y - (minY + TILE / 2);
          if (Math.abs(dx) > Math.abs(dy)) {
            b.x = dx > 0 ? minX + TILE + r : minX - r;
          } else {
            b.y = dy > 0 ? minY + TILE + r : minY - r;
          }
        }
        changed = true;
      }
    }
    if (!changed) break;
    moved = true;
  }
  return moved;
}

/**
 * Advance a body by dt seconds with axis-separated movement: X first, resolve,
 * then Y, resolve. Velocity on an axis is cancelled only when the move on that
 * axis was cut short, so the player slides along walls instead of sticking.
 */
export function moveAndCollide(b: Body, grid: SolidGrid, dt: number): void {
  // Sub-step so a single step never exceeds a fraction of the radius.
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / (PLAYER_RADIUS * 0.5)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const wantX = b.vx * h;
    const x0 = b.x;
    b.x += wantX;
    resolveCircle(b, grid);
    if (Math.abs(b.x - x0) < Math.abs(wantX) * 0.5) b.vx = 0;

    const wantY = b.vy * h;
    const y0 = b.y;
    b.y += wantY;
    resolveCircle(b, grid);
    if (Math.abs(b.y - y0) < Math.abs(wantY) * 0.5) b.vy = 0;
  }
}

// --- Interaction target -------------------------------------------------------

/** True when pressing E on the object does something (locked doors, items, notes, terminals, ghosts). */
export function isInteractable(obj: LevelObject, unlockedIds: readonly string[]): boolean {
  if (obj.type === "door") return isObjectSolid(obj, unlockedIds);
  return true;
}

/** Nearest interactable object within INTERACT_RANGE of (x,y), or null. */
export function nearestInteractable(
  room: Room,
  state: GameState,
  x: number,
  y: number,
  range = INTERACT_RANGE
): LevelObject | null {
  const rs = state.roomStates[room.id];
  const removed = rs?.removedObjectIds ?? [];
  const unlocked = rs?.unlockedObjectIds ?? [];
  let best: LevelObject | null = null;
  let bestD = range;
  for (const o of room.objects) {
    if (removed.includes(o.id) || !isInteractable(o, unlocked)) continue;
    const c = tileCenter(o.position.col, o.position.row);
    const d = Math.hypot(c.x - x, c.y - y);
    if (d <= bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** Unlocked door that leads somewhere (exit or alcove) at the given tile, if any. */
export function walkableDoorAt(
  room: Room,
  state: GameState,
  col: number,
  row: number
): DoorObject | null {
  const unlocked = state.roomStates[room.id]?.unlockedObjectIds ?? [];
  for (const o of room.objects) {
    if (o.type !== "door" || o.position.col !== col || o.position.row !== row) continue;
    if (!isObjectSolid(o, unlocked)) return o as DoorObject;
  }
  return null;
}

// --- Facing ---------------------------------------------------------------------

export type Facing8 = "e" | "se" | "s" | "sw" | "w" | "nw" | "n" | "ne";
const FACINGS: Facing8[] = ["e", "se", "s", "sw", "w", "nw", "n", "ne"];

/** Quantise a direction vector to one of 8 compass facings (screen coordinates, +y down). */
export function facingFromVector(x: number, y: number, fallback: Facing8 = "s"): Facing8 {
  if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) return fallback;
  const a = Math.atan2(y, x); // 0 = east, +π/2 = south
  const idx = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return FACINGS[idx];
}

export type Cardinal = "north" | "south" | "east" | "west";

/** Cardinal direction of the dominant axis of a vector. */
export function cardinalFromVector(x: number, y: number): Cardinal {
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? "east" : "west";
  return y > 0 ? "south" : "north";
}

export const CARDINAL_DELTA: Record<Cardinal, { dc: number; dr: number }> = {
  north: { dc: 0, dr: -1 },
  south: { dc: 0, dr: 1 },
  east: { dc: 1, dr: 0 },
  west: { dc: -1, dr: 0 },
};

/** Convenience used by callers that only have a Level. */
export function findRoom(level: Level, id: string): Room {
  return level.rooms.find((r) => r.id === id)!;
}
