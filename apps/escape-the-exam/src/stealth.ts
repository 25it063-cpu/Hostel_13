// stealth.ts — the Hall Monitor patrol, vision, chase, plus hiding desks.
// App-side only: the engine has no per-frame hook, so the main loop drives this.
// Pure maths (no DOM, no engine calls) so it can be unit tested.

import { TILE, type SolidGrid, type Vec } from "./physics.js";

export interface TilePos {
  col: number;
  row: number;
}

// --- Tuning (slow and fair: the monitor is always slower than the player's 180 px/s) ---
export const PATROL_SPEED = 70;
export const CHASE_SPEED = 120;
export const SUSPECT_SECONDS = 0.5; // in view this long before it reacts
export const CHASE_SECONDS = 5; // chase lasts this long after it last saw you
export const LOST_PAUSE = 1.2;
export const CATCH_DIST = 36;
export const BUMP_DIST = 30;
export const ENTRY_GRACE = 2.5; // monitor ignores you this long after you enter a room
export const CATCH_GRACE = 3.5; // and after catching you
export const VISION_HALF = 0.6; // radians, ~34° each side
export const BASE_VISION = 4 * TILE; // cone length when you stand in a lamp's light
export const FLASHLIGHT_VISION = 6 * TILE; // flashlight on: it notices you from here
export const DARK_VISION = 2 * TILE; // flashlight off, in the dark
export const MIN_MARKS_AFTER_FIRST_CATCH = 10;

/** Rooms with a Hall Monitor: every room except the entrance and the final exam room. */
export const MONITOR_WAYPOINTS: Record<string, TilePos[]> = {
  classroom1: [
    { col: 1, row: 4 }, { col: 5, row: 6 }, { col: 9, row: 6 }, { col: 9, row: 4 }, { col: 5, row: 4 },
  ],
  library: [
    { col: 1, row: 4 }, { col: 5, row: 6 }, { col: 9, row: 5 }, { col: 8, row: 3 }, { col: 5, row: 2 },
  ],
  classroom2: [
    { col: 1, row: 4 }, { col: 5, row: 6 }, { col: 9, row: 6 }, { col: 9, row: 4 }, { col: 5, row: 4 },
  ],
  office: [
    { col: 1, row: 4 }, { col: 5, row: 6 }, { col: 9, row: 6 }, { col: 7, row: 2 }, { col: 5, row: 1 },
  ],
};

/** Hiding desks per room (app-defined; on free floor, never on walls or objects). */
export const DESKS: Record<string, TilePos[]> = {
  entrance: [{ col: 2, row: 2 }, { col: 8, row: 5 }, { col: 3, row: 5 }],
  classroom1: [{ col: 3, row: 4 }, { col: 8, row: 6 }, { col: 10, row: 5 }],
  library: [{ col: 7, row: 4 }, { col: 3, row: 5 }, { col: 8, row: 6 }],
  classroom2: [{ col: 3, row: 4 }, { col: 8, row: 6 }, { col: 10, row: 5 }],
  office: [{ col: 7, row: 5 }, { col: 3, row: 5 }, { col: 9, row: 3 }],
  exam: [{ col: 3, row: 4 }, { col: 8, row: 6 }, { col: 10, row: 5 }],
};

export const ROASTS = [
  "Caught! Your hall pass has expired, and so has your alibi.",
  "Out of bounds after midnight? Bold. Marks deducted.",
  "I have seen smoother moves in a badly normalised table.",
  "Back to the door with you. Walk, don't run. You ran.",
  "Even a NULL would have hidden better than that.",
  "Your marks left the room before you did.",
];

export function roastFor(n: number): string {
  return ROASTS[((n % ROASTS.length) + ROASTS.length) % ROASTS.length];
}

/** First catch can never end the run: it floors at 10 marks. Later catches cost a plain 10. */
export function marksAfterCatch(marks: number, previousCatches: number): number {
  const next = marks - 10;
  return previousCatches === 0 ? Math.max(MIN_MARKS_AFTER_FIRST_CATCH, next) : Math.max(0, next);
}

/** How far the monitor can notice you. */
export function visionRange(flashlightOn: boolean, inLampLight: boolean): number {
  if (flashlightOn) return FLASHLIGHT_VISION;
  return inLampLight ? BASE_VISION : DARK_VISION;
}

// --- Grid helpers --------------------------------------------------------------------

const solidAt = (g: SolidGrid, col: number, row: number): boolean =>
  col < 0 || row < 0 || col >= g.width || row >= g.height || g.solid[row * g.width + col];

/** Copy of the grid with extra tiles blocked (used to keep the monitor out of doorways). */
export function withBlocked(g: SolidGrid, tiles: readonly TilePos[]): SolidGrid {
  const solid = g.solid.slice();
  for (const t of tiles) {
    if (t.col >= 0 && t.row >= 0 && t.col < g.width && t.row < g.height) solid[t.row * g.width + t.col] = true;
  }
  return { width: g.width, height: g.height, solid };
}

/** Shortest 4-neighbour tile path (inclusive of both ends), or null. */
export function findPath(g: SolidGrid, from: TilePos, to: TilePos): TilePos[] | null {
  if (solidAt(g, to.col, to.row)) return null;
  const key = (c: number, r: number): number => r * g.width + c;
  const prev = new Map<number, number>();
  const start = key(from.col, from.row);
  prev.set(start, -1);
  const queue: TilePos[] = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (cur.col === to.col && cur.row === to.row) {
      const out: TilePos[] = [];
      let k = key(cur.col, cur.row);
      while (k !== -1) {
        out.push({ col: k % g.width, row: Math.floor(k / g.width) });
        k = prev.get(k)!;
      }
      return out.reverse();
    }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cur.col + dc;
      const r = cur.row + dr;
      if (solidAt(g, c, r) || prev.has(key(c, r))) continue;
      prev.set(key(c, r), key(cur.col, cur.row));
      queue.push({ col: c, row: r });
    }
  }
  return null;
}

/** Distance along a ray before it hits a solid tile, capped at `range`. */
export function castRay(g: SolidGrid, x: number, y: number, angle: number, range: number): number {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  for (let d = 0; d < range; d += 12) {
    if (solidAt(g, Math.floor((x + dx * d) / TILE), Math.floor((y + dy * d) / TILE))) return Math.max(0, d - 6);
  }
  return range;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// --- Monitor ---------------------------------------------------------------------------

export type MonitorState = "patrol" | "chase" | "lost" | "stunned";

export interface Monitor {
  x: number;
  y: number;
  angle: number; // facing, radians
  state: MonitorState;
  wp: number;
  path: TilePos[];
  pathIdx: number;
  repath: number; // seconds until the chase path is recomputed
  suspicion: number; // 0..1
  chaseT: number;
  lostT: number;
  stunT: number;
  lastKnown: Vec | null;
  seen: boolean; // sees the player this frame
}

/** Create the room's monitor at the waypoint farthest from where the player enters. */
export function createMonitor(roomId: string, entry: TilePos): Monitor | null {
  const wps = MONITOR_WAYPOINTS[roomId];
  if (!wps || wps.length === 0) return null;
  let best = 0;
  let bestD = -1;
  wps.forEach((w, i) => {
    const d = Math.abs(w.col - entry.col) + Math.abs(w.row - entry.row);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  });
  const w = wps[best];
  return {
    x: (w.col + 0.5) * TILE,
    y: (w.row + 0.5) * TILE,
    angle: Math.PI / 2,
    state: "stunned",
    wp: best,
    path: [],
    pathIdx: 0,
    repath: 0,
    suspicion: 0,
    chaseT: 0,
    lostT: 0,
    stunT: ENTRY_GRACE,
    lastKnown: null,
    seen: false,
  };
}

/** Put the monitor back at its start and give the player a grace period (after a catch). */
export function resetMonitor(m: Monitor, roomId: string, entry: TilePos): void {
  const fresh = createMonitor(roomId, entry);
  if (!fresh) return;
  Object.assign(m, fresh, { stunT: CATCH_GRACE });
}

const tileOf = (x: number, y: number): TilePos => ({ col: Math.floor(x / TILE), row: Math.floor(y / TILE) });

/** Cone test: in range, inside the angle, and no solid tile in between. */
export function canSee(m: Pick<Monitor, "x" | "y" | "angle">, grid: SolidGrid, px: number, py: number, range: number): boolean {
  const dx = px - m.x;
  const dy = py - m.y;
  const dist = Math.hypot(dx, dy);
  if (dist > range) return false;
  if (dist > 1 && Math.abs(angleDiff(Math.atan2(dy, dx), m.angle)) > VISION_HALF) return false;
  return castRay(grid, m.x, m.y, Math.atan2(dy, dx), dist) >= dist - 8;
}

/** Fan of points for drawing the vision cone, clipped by walls. */
export function visionCone(m: Monitor, grid: SolidGrid, range: number, rays = 18): Vec[] {
  const pts: Vec[] = [{ x: m.x, y: m.y }];
  for (let i = 0; i <= rays; i++) {
    const a = m.angle - VISION_HALF + ((2 * VISION_HALF) / rays) * i;
    const d = castRay(grid, m.x, m.y, a, range);
    pts.push({ x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d });
  }
  return pts;
}

export interface MonitorContext {
  /** Solid tiles for line of sight. */
  grid: SolidGrid;
  /** Solid tiles plus doorways, for pathfinding. */
  pathGrid: SolidGrid;
  waypoints: readonly TilePos[];
  player: Vec;
  hidden: boolean;
  range: number;
}

export interface MonitorEvents {
  caught: boolean;
  alerted: boolean;
}

function turnToward(m: Monitor, target: number, dt: number): void {
  m.angle += angleDiff(target, m.angle) * (1 - Math.exp(-8 * dt));
}

/** Walk along m.path at `speed`; returns true when the path is finished. */
function followPath(m: Monitor, speed: number, dt: number): boolean {
  let budget = speed * dt;
  while (m.pathIdx < m.path.length && budget > 0) {
    const n = m.path[m.pathIdx];
    const tx = (n.col + 0.5) * TILE;
    const ty = (n.row + 0.5) * TILE;
    const dx = tx - m.x;
    const dy = ty - m.y;
    const d = Math.hypot(dx, dy);
    if (d <= budget) {
      m.x = tx;
      m.y = ty;
      budget -= d;
      m.pathIdx++;
    } else {
      m.x += (dx / d) * budget;
      m.y += (dy / d) * budget;
      turnToward(m, Math.atan2(dy, dx), dt);
      return false;
    }
  }
  return m.pathIdx >= m.path.length;
}

function setPath(m: Monitor, g: SolidGrid, to: TilePos): void {
  const p = findPath(g, tileOf(m.x, m.y), to);
  m.path = p ?? [];
  m.pathIdx = p && p.length > 1 ? 1 : p ? 1 : 0;
}

/** Advance the monitor by dt seconds. */
export function updateMonitor(m: Monitor, dt: number, c: MonitorContext): MonitorEvents {
  const ev: MonitorEvents = { caught: false, alerted: false };

  if (m.stunT > 0) {
    m.stunT -= dt;
    m.state = "stunned";
    m.seen = false;
    m.suspicion = 0;
    if (m.stunT <= 0) m.state = "patrol";
    return ev;
  }

  const dist = Math.hypot(c.player.x - m.x, c.player.y - m.y);
  let seen = !c.hidden && canSee(m, c.grid, c.player.x, c.player.y, c.range);
  const bumped = !c.hidden && dist < BUMP_DIST;
  if (bumped) seen = true;
  m.seen = seen;

  if (m.state === "chase") {
    if (seen) {
      m.chaseT = CHASE_SECONDS;
      m.lastKnown = { x: c.player.x, y: c.player.y };
    } else {
      m.chaseT -= dt;
    }
    if (m.chaseT <= 0) {
      m.state = "lost";
      m.lostT = LOST_PAUSE;
      m.suspicion = 0;
      m.path = [];
      m.pathIdx = 0;
      return ev;
    }
    m.repath -= dt;
    if (m.lastKnown && (m.repath <= 0 || m.pathIdx >= m.path.length)) {
      const goal = tileOf(m.lastKnown.x, m.lastKnown.y);
      const here = tileOf(m.x, m.y);
      if (goal.col !== here.col || goal.row !== here.row) setPath(m, c.pathGrid, goal);
      else {
        m.path = [];
        m.pathIdx = 0;
      }
      m.repath = 0.25;
    }
    followPath(m, CHASE_SPEED, dt);
    if (!c.hidden && dist < CATCH_DIST) ev.caught = true;
    return ev;
  }

  if (m.state === "lost") {
    m.lostT -= dt;
    if (m.lostT <= 0) {
      m.state = "patrol";
      m.path = [];
      m.pathIdx = 0;
    }
    return ev;
  }

  // Patrol: suspicion builds while you stay in view, then it gives chase.
  m.suspicion = seen ? Math.min(1, m.suspicion + (bumped ? 1 : dt / SUSPECT_SECONDS)) : Math.max(0, m.suspicion - dt);
  if (m.suspicion >= 1) {
    m.state = "chase";
    m.chaseT = CHASE_SECONDS;
    m.lastKnown = { x: c.player.x, y: c.player.y };
    m.path = [];
    m.pathIdx = 0;
    m.repath = 0;
    ev.alerted = true;
    return ev;
  }
  if (m.suspicion > 0.05 && seen) {
    // Stops and stares at you while it makes up its mind.
    turnToward(m, Math.atan2(c.player.y - m.y, c.player.x - m.x), dt);
    return ev;
  }

  if (m.pathIdx >= m.path.length) {
    const arrived = m.path.length > 0;
    if (arrived || m.path.length === 0) m.wp = (m.wp + 1) % c.waypoints.length;
    setPath(m, c.pathGrid, c.waypoints[m.wp]);
    if (m.path.length === 0) return ev;
  }
  followPath(m, PATROL_SPEED, dt);
  return ev;
}

// --- Desks -------------------------------------------------------------------------------

/** Nearest desk within `range` of (x, y), or null. */
export function nearestDesk(
  desks: readonly TilePos[],
  x: number,
  y: number,
  range: number
): { desk: TilePos; dist: number } | null {
  let best: { desk: TilePos; dist: number } | null = null;
  for (const d of desks) {
    const dist = Math.hypot((d.col + 0.5) * TILE - x, (d.row + 0.5) * TILE - y);
    if (dist <= range && (!best || dist < best.dist)) best = { desk: d, dist };
  }
  return best;
}
