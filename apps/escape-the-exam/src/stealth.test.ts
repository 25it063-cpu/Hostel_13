// stealth.test.ts — Hall Monitor patrol, vision, chase, catch rules and desk placement.
import { describe, it, expect } from "vitest";
import { loadLevel, createInitialState } from "wraith-engine";
import levelJson from "./levels/escape-the-exam.json";
import { TILE, MAX_SPEED, buildSolidGrid, type SolidGrid } from "./physics.js";
import {
  DESKS,
  MONITOR_WAYPOINTS,
  CHASE_SPEED,
  PATROL_SPEED,
  BASE_VISION,
  FLASHLIGHT_VISION,
  DARK_VISION,
  CATCH_GRACE,
  CATCH_DIST,
  isCaught,
  LOST_PAUSE,
  ENTRY_GRACE,
  canSee,
  createMonitor,
  findPath,
  marksAfterCatch,
  nearestDesk,
  resetMonitor,
  roastFor,
  updateMonitor,
  visionRange,
  withBlocked,
  type Monitor,
  type MonitorContext,
  type TilePos,
} from "./stealth.js";

const level = loadLevel(JSON.stringify(levelJson));
const state = createInitialState(level);

function reachable(g: SolidGrid, from: TilePos): number {
  const seen = new Set<number>([from.row * g.width + from.col]);
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = q[i].col + dc;
      const r = q[i].row + dr;
      if (c < 0 || r < 0 || c >= g.width || r >= g.height || g.solid[r * g.width + c]) continue;
      const k = r * g.width + c;
      if (!seen.has(k)) {
        seen.add(k);
        q.push({ col: c, row: r });
      }
    }
  }
  return seen.size;
}

describe("level layout", () => {
  it("gives a monitor to every room except the entrance and the exam room", () => {
    expect(Object.keys(MONITOR_WAYPOINTS).sort()).toEqual(["classroom1", "classroom2", "library", "office"]);
    for (const r of level.rooms) {
      const m = createMonitor(r.id, { col: 5, row: 5 });
      expect(m !== null).toBe(!["entrance", "exam"].includes(r.id));
    }
  });

  for (const room of level.rooms) {
    describe(room.id, () => {
      const desks = DESKS[room.id] ?? [];
      const base = buildSolidGrid(room, state);
      const withDesks = buildSolidGrid(room, state, desks);
      const entry = room.entryPoints[0].position;

      it("has 2 or 3 desks on free floor, not on walls, objects or doors", () => {
        expect(desks.length).toBeGreaterThanOrEqual(2);
        expect(desks.length).toBeLessThanOrEqual(3);
        expect(new Set(desks.map((d) => `${d.col},${d.row}`)).size).toBe(desks.length);
        for (const d of desks) {
          expect(base.solid[d.row * base.width + d.col]).toBe(false);
          expect(room.objects.some((o) => o.position.col === d.col && o.position.row === d.row)).toBe(false);
        }
      });

      it("keeps the floor connected and every desk reachable", () => {
        expect(reachable(withDesks, entry)).toBe(reachable(base, entry) - desks.length);
        for (const d of desks) {
          const ok = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => {
            const c = d.col + dc;
            const r = d.row + dr;
            return !withDesks.solid[r * withDesks.width + c] && findPath(withDesks, entry, { col: c, row: r }) !== null;
          });
          expect(ok).toBe(true);
        }
      });

      const wps = MONITOR_WAYPOINTS[room.id];
      if (wps) {
        it("patrols a loop of reachable floor waypoints away from doors", () => {
          const doors = room.objects.filter((o) => o.type === "door").map((o) => o.position);
          const pathGrid = withBlocked(withDesks, doors);
          expect(wps.length).toBeGreaterThanOrEqual(3);
          wps.forEach((w, i) => {
            expect(pathGrid.solid[w.row * pathGrid.width + w.col]).toBe(false);
            expect(findPath(pathGrid, w, wps[(i + 1) % wps.length])).not.toBeNull();
          });
        });
      }
    });
  }
});

describe("vision and rules", () => {
  it("uses 6 tiles with the flashlight on, 4 in lamp light, 2 in the dark", () => {
    expect(visionRange(true, false)).toBe(FLASHLIGHT_VISION);
    expect(visionRange(true, false)).toBe(6 * TILE);
    expect(visionRange(false, true)).toBe(BASE_VISION);
    expect(visionRange(false, false)).toBe(DARK_VISION);
    expect(DARK_VISION).toBe(2 * TILE);
  });

  it("is slower than the player when chasing", () => {
    expect(CHASE_SPEED).toBeLessThan(MAX_SPEED);
    expect(PATROL_SPEED).toBeLessThan(CHASE_SPEED);
  });

  it("never ends the run on the first catch, but later catches can", () => {
    expect(marksAfterCatch(100, 0)).toBe(90);
    expect(marksAfterCatch(10, 0)).toBe(10);
    expect(marksAfterCatch(15, 0)).toBe(10);
    expect(marksAfterCatch(10, 1)).toBe(0);
    expect(roastFor(0).length).toBeGreaterThan(0);
    expect(roastFor(-1).length).toBeGreaterThan(0);
  });

  it("finds the nearest desk in reach", () => {
    const desks = [{ col: 2, row: 2 }, { col: 8, row: 5 }];
    expect(nearestDesk(desks, 2.5 * TILE, 3.5 * TILE, 1.3 * TILE)?.desk).toEqual(desks[0]);
    expect(nearestDesk(desks, 5 * TILE, 4 * TILE, 1.3 * TILE)).toBeNull();
  });
});

// Open 12x8 room with a wall ring and a wall segment at column 6, rows 1..4.
function openGrid(): SolidGrid {
  const w = 12;
  const h = 8;
  const solid = new Array<boolean>(w * h).fill(false);
  for (let c = 0; c < w; c++) solid[c] = solid[(h - 1) * w + c] = true;
  for (let r = 0; r < h; r++) solid[r * w] = solid[r * w + w - 1] = true;
  return { width: w, height: h, solid };
}

function ctxFor(grid: SolidGrid, px: number, py: number, over: Partial<MonitorContext> = {}): MonitorContext {
  return {
    grid,
    pathGrid: grid,
    waypoints: [{ col: 2, row: 2 }, { col: 9, row: 2 }, { col: 9, row: 6 }],
    player: { x: px, y: py },
    hidden: false,
    range: FLASHLIGHT_VISION,
    ...over,
  };
}

function awake(): Monitor {
  const m = createMonitor("library", { col: 5, row: 5 })!;
  m.stunT = 0;
  m.state = "patrol";
  m.x = 2.5 * TILE;
  m.y = 3.5 * TILE;
  m.angle = 0; // facing east
  return m;
}

describe("monitor behaviour", () => {
  const g = openGrid();

  it("sees inside the cone and range, not behind it, beyond range or through walls", () => {
    const m = awake();
    expect(canSee(m, g, m.x + 3 * TILE, m.y, 6 * TILE)).toBe(true);
    expect(canSee(m, g, m.x - 3 * TILE, m.y, 6 * TILE)).toBe(false);
    expect(canSee(m, g, m.x + 3 * TILE, m.y, 2 * TILE)).toBe(false);
    const walled = { ...g, solid: g.solid.slice() };
    walled.solid[3 * walled.width + 4] = true; // wall tile between them on row 3
    expect(canSee(m, walled, m.x + 3 * TILE, m.y, 6 * TILE)).toBe(false);
  });

  it("becomes suspicious, then chases, and catches a visible player", () => {
    const m = awake();
    const px = m.x + 3 * TILE;
    const py = m.y;
    let alerted = false;
    for (let i = 0; i < 60 && !alerted; i++) alerted = updateMonitor(m, 1 / 60, ctxFor(g, px, py)).alerted;
    expect(alerted).toBe(true);
    expect(m.state).toBe("chase");
    let caught = false;
    for (let i = 0; i < 600 && !caught; i++) caught = updateMonitor(m, 1 / 60, ctxFor(g, px, py)).caught;
    expect(caught).toBe(true);
  });

  it("cannot see or catch a hidden player", () => {
    const m = awake();
    const px = m.x + 3 * TILE;
    for (let i = 0; i < 600; i++) {
      const ev = updateMonitor(m, 1 / 60, ctxFor(g, px, m.y, { hidden: true }));
      expect(ev.alerted).toBe(false);
      expect(ev.caught).toBe(false);
    }
    expect(m.state).toBe("patrol");
  });

  it("does not notice a player outside the shortened dark range", () => {
    const m = awake();
    for (let i = 0; i < 120; i++) {
      expect(updateMonitor(m, 1 / 60, ctxFor(g, m.x + 3 * TILE, m.y, { range: DARK_VISION })).alerted).toBe(false);
    }
  });

  it("gives up the chase a few seconds after losing sight", () => {
    const m = awake();
    m.state = "chase";
    m.chaseT = 5;
    m.lastKnown = { x: m.x, y: m.y };
    for (let i = 0; i < 60 * 6; i++) updateMonitor(m, 1 / 60, ctxFor(g, 10.5 * TILE, 6.5 * TILE, { hidden: true }));
    expect(["lost", "patrol"]).toContain(m.state);
  });

  it("ignores the player during the entry and post-catch grace periods", () => {
    const m = createMonitor("library", { col: 5, row: 5 })!;
    expect(m.stunT).toBe(ENTRY_GRACE);
    const px = m.x + 1 * TILE;
    for (let i = 0; i < 60; i++) {
      const ev = updateMonitor(m, 1 / 60, ctxFor(g, px, m.y));
      expect(ev.caught || ev.alerted).toBe(false);
    }
    resetMonitor(m, "library", { col: 5, row: 5 });
    expect(m.stunT).toBe(CATCH_GRACE);
  });

  it("patrols between waypoints on its own", () => {
    const m = awake();
    const start = { x: m.x, y: m.y };
    for (let i = 0; i < 60 * 3; i++) updateMonitor(m, 1 / 60, ctxFor(g, 10.5 * TILE, 6.5 * TILE, { hidden: true }));
    expect(Math.hypot(m.x - start.x, m.y - start.y)).toBeGreaterThan(40);
  });
});

describe("chase fix", () => {
  const g = openGrid();

  it("chases at 0.9x the player speed and catches within 0.6 tile", () => {
    expect(CHASE_SPEED).toBeCloseTo(0.9 * MAX_SPEED);
    expect(CATCH_DIST).toBeCloseTo(0.6 * TILE);
    expect(isCaught(0, 0, CATCH_DIST - 1, 0)).toBe(true);
    expect(isCaught(0, 0, CATCH_DIST + 1, 0)).toBe(false);
    expect(isCaught(0, 0, 10, 0, true)).toBe(false);
  });

  it("routes around a wall and reaches a player behind it", () => {
    const w = { ...g, solid: g.solid.slice() };
    for (let r = 1; r <= 5; r++) w.solid[r * w.width + 6] = true; // wall with a gap at row 6
    const m = awake();
    m.x = 3.5 * TILE;
    m.y = 3.5 * TILE;
    m.state = "chase";
    m.chaseT = 5;
    const player = { x: 9.5 * TILE, y: 3.5 * TILE };
    m.lastKnown = { ...player };
    let caught = false;
    for (let i = 0; i < 60 * 15 && !caught; i++) {
      caught = updateMonitor(m, 1 / 60, ctxFor(w, player.x, player.y, { grid: g, pathGrid: w })).caught;
    }
    expect(caught).toBe(true);
  });

  it("findPath goes around obstacles and returns null when boxed in", () => {
    const w = { ...g, solid: g.solid.slice() };
    for (let r = 1; r <= 5; r++) w.solid[r * w.width + 6] = true;
    const p = findPath(w, { col: 3, row: 3 }, { col: 9, row: 3 })!;
    expect(p.some((t) => t.row === 6 && t.col === 6)).toBe(true);
    for (let r = 1; r <= 6; r++) w.solid[r * w.width + 6] = true;
    expect(findPath(w, { col: 3, row: 3 }, { col: 9, row: 3 })).toBeNull();
  });

  it("when sight is lost it searches the last known spot ~3s then patrols", () => {
    const m = awake();
    m.state = "chase";
    m.chaseT = 5;
    m.lastKnown = { x: 5.5 * TILE, y: 3.5 * TILE };
    const hiddenCtx = ctxFor(g, 10.5 * TILE, 6.5 * TILE, { hidden: true });
    updateMonitor(m, 1 / 60, hiddenCtx);
    expect(m.state).toBe("lost");
    for (let i = 0; i < 60 * 4; i++) updateMonitor(m, 1 / 60, hiddenCtx);
    expect(Math.hypot(m.x - 5.5 * TILE, m.y - 3.5 * TILE)).toBeLessThan(TILE);
    expect(LOST_PAUSE).toBe(3);
    for (let i = 0; i < 60 * 6; i++) updateMonitor(m, 1 / 60, hiddenCtx);
    expect(m.state).toBe("patrol");
  });
});