// physics.test.ts — free movement: speed, normalised diagonals, wall sliding, interaction range.
import { describe, it, expect } from "vitest";
import {
  TILE,
  MAX_SPEED,
  PLAYER_RADIUS,
  inputVector,
  updateVelocity,
  moveAndCollide,
  facingFromVector,
  nearestInteractable,
  tileCenter,
  tileAt,
  type Body,
  type SolidGrid,
} from "./physics.js";
import type { GameState, Room } from "wraith-engine";

const none = { left: false, right: false, up: false, down: false };

function grid(w: number, h: number, walls: [number, number][]): SolidGrid {
  const solid = new Array<boolean>(w * h).fill(false);
  for (const [c, r] of walls) solid[r * w + c] = true;
  return { width: w, height: h, solid };
}

/** 6x4 room: border walls plus a pillar at (3,2). */
function room6x4(): SolidGrid {
  const walls: [number, number][] = [];
  for (let c = 0; c < 6; c++) walls.push([c, 0], [c, 3]);
  for (let r = 0; r < 4; r++) walls.push([0, r], [5, r]);
  walls.push([3, 2]);
  return grid(6, 4, walls);
}

describe("input and velocity", () => {
  it("normalises diagonals", () => {
    const v = inputVector({ ...none, right: true, down: true });
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
    expect(inputVector({ ...none, left: true, right: true })).toEqual({ x: 0, y: 0 });
  });

  it("accelerates smoothly to 180 px/s and never exceeds it, diagonals included", () => {
    const b: Body = { x: 0, y: 0, vx: 0, vy: 0 };
    updateVelocity(b, inputVector({ ...none, right: true }), 1 / 60);
    expect(b.vx).toBeGreaterThan(0);
    expect(b.vx).toBeLessThan(MAX_SPEED);
    for (let i = 0; i < 120; i++) updateVelocity(b, inputVector({ ...none, right: true, down: true }), 1 / 60);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(MAX_SPEED, 5);
  });

  it("friction brings the body to rest", () => {
    const b: Body = { x: 0, y: 0, vx: MAX_SPEED, vy: 0 };
    updateVelocity(b, { x: 0, y: 0 }, 1 / 60);
    expect(b.vx).toBeLessThan(MAX_SPEED);
    for (let i = 0; i < 120; i++) updateVelocity(b, { x: 0, y: 0 }, 1 / 60);
    expect(b.vx).toBe(0);
  });
});

describe("collision", () => {
  it("never enters a wall tile at any frame rate", () => {
    for (const dt of [1 / 240, 1 / 60, 1 / 30]) {
      const g = room6x4();
      const c = tileCenter(1, 1);
      const b: Body = { x: c.x, y: c.y, vx: MAX_SPEED, vy: MAX_SPEED };
      for (let i = 0; i < 600; i++) {
        updateVelocity(b, inputVector({ ...none, right: true, down: true }), dt);
        moveAndCollide(b, g, dt);
        expect(b.x).toBeGreaterThanOrEqual(TILE + PLAYER_RADIUS - 1e-6);
        expect(b.x).toBeLessThanOrEqual(5 * TILE - PLAYER_RADIUS + 1e-6);
        expect(b.y).toBeGreaterThanOrEqual(TILE + PLAYER_RADIUS - 1e-6);
        expect(b.y).toBeLessThanOrEqual(3 * TILE - PLAYER_RADIUS + 1e-6);
      }
    }
  });

  it("slides along a wall instead of sticking when pushing diagonally into it", () => {
    const g = room6x4();
    const c = tileCenter(1, 1);
    const b: Body = { x: c.x, y: c.y, vx: 0, vy: 0 };
    // Push left+down against the left wall: should keep moving down.
    const startY = b.y;
    for (let i = 0; i < 40; i++) {
      updateVelocity(b, inputVector({ ...none, left: true, down: true }), 1 / 60);
      moveAndCollide(b, g, 1 / 60);
    }
    expect(b.y - startY).toBeGreaterThan(40);
    expect(b.x).toBeGreaterThanOrEqual(TILE + PLAYER_RADIUS - 1e-6);
  });

  it("blocks and slides around a solid pillar", () => {
    const g = room6x4();
    const c = tileCenter(1, 2);
    const b: Body = { x: c.x, y: c.y, vx: 0, vy: 0 };
    for (let i = 0; i < 400; i++) {
      updateVelocity(b, inputVector({ ...none, right: true }), 1 / 60);
      moveAndCollide(b, g, 1 / 60);
    }
    expect(b.x).toBeLessThanOrEqual(3 * TILE - PLAYER_RADIUS + 1e-6);
    expect(tileAt(b.x, b.y).col).toBe(2);
  });
});

describe("facing", () => {
  it("quantises to 8 directions", () => {
    expect(facingFromVector(1, 0)).toBe("e");
    expect(facingFromVector(1, 1)).toBe("se");
    expect(facingFromVector(0, 1)).toBe("s");
    expect(facingFromVector(-1, 1)).toBe("sw");
    expect(facingFromVector(-1, 0)).toBe("w");
    expect(facingFromVector(-1, -1)).toBe("nw");
    expect(facingFromVector(0, -1)).toBe("n");
    expect(facingFromVector(1, -1)).toBe("ne");
    expect(facingFromVector(0, 0, "w")).toBe("w");
  });
});

describe("interaction target", () => {
  const room = {
    id: "r",
    width: 6,
    height: 4,
    walls: [],
    objects: [
      { id: "near", type: "note", position: { col: 2, row: 1 }, variants: [] },
      { id: "far", type: "terminal", position: { col: 5, row: 1 }, variants: [] },
      { id: "open", type: "door", position: { col: 2, row: 2 } },
    ],
  } as unknown as Room;
  const state = { roomStates: {} } as unknown as GameState;

  it("picks the nearest object within 1.3 tiles and ignores walkable doors", () => {
    const c = tileCenter(1, 1);
    expect(nearestInteractable(room, state, c.x, c.y)?.id).toBe("near");
    const far = tileCenter(4, 3);
    expect(nearestInteractable(room, state, far.x, far.y)).toBeNull();
  });
});
