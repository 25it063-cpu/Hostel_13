// camera.test.ts — camera clamping, look-ahead and screen shake.
import { describe, it, expect, beforeEach } from "vitest";
import { clampAxis, updateCamera, screenShake, stepShake, resetShake, viewSize, LOOK_AHEAD } from "./camera.js";
import { MAX_SPEED } from "./physics.js";

describe("camera", () => {
  it("clamps to room bounds and centres a room smaller than the view", () => {
    expect(clampAxis(0, 400, 1000)).toBe(200);
    expect(clampAxis(1000, 400, 1000)).toBe(800);
    expect(clampAxis(500, 400, 1000)).toBe(500);
    expect(clampAxis(10, 1200, 1000)).toBe(500);
  });

  it("looks ahead in the movement direction and eases toward the target", () => {
    const cam = { x: 500, y: 500 };
    const view = { w: 400, h: 400 };
    const room = { w: 1000, h: 1000 };
    updateCamera(cam, { x: 500, y: 500, vx: MAX_SPEED, vy: 0 }, view, room, 0, true);
    expect(cam.x).toBeCloseTo(500 + LOOK_AHEAD);
    const before = cam.x;
    updateCamera(cam, { x: 600, y: 500, vx: 0, vy: 0 }, view, room, 1 / 60);
    expect(cam.x).toBeGreaterThan(before);
    expect(cam.x).toBeLessThan(600);
  });

  it("shows at least 8x6.5 tiles", () => {
    const v = viewSize(1920, 1080);
    expect(v.w).toBeGreaterThanOrEqual(8 * 96 - 1e-6);
    expect(v.h).toBeGreaterThanOrEqual(6.5 * 96 - 1e-6);
  });
});

describe("screenShake", () => {
  beforeEach(resetShake);

  it("is idle by default, shakes within intensity, and decays to zero", () => {
    expect(stepShake(16)).toEqual({ x: 0, y: 0 });
    screenShake(10, 200);
    const o = stepShake(16, () => 1);
    expect(o.x).toBeGreaterThan(0);
    expect(o.x).toBeLessThanOrEqual(10);
    stepShake(300);
    expect(stepShake(16, () => 1)).toEqual({ x: 0, y: 0 });
  });

  it("ignores zero intensity or duration", () => {
    screenShake(0, 200);
    screenShake(5, 0);
    expect(stepShake(16, () => 1)).toEqual({ x: 0, y: 0 });
  });
});
