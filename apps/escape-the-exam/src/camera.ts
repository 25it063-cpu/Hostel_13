// camera.ts — smooth-follow camera with look-ahead, room clamping and screen shake.
// Pure state + maths; the renderer reads the result.

import { MAX_SPEED, TILE } from "./physics.js";

export interface Camera {
  /** Centre of the view in world pixels. */
  x: number;
  y: number;
}

export const LOOK_AHEAD = 40; // px at full speed
export const FOLLOW_RATE = 6; // 1/s, exponential smoothing

/** Clamp a view centre so the view stays inside [0, room]; centre the room if it is smaller than the view. */
export function clampAxis(center: number, viewSize: number, roomSize: number): number {
  if (viewSize >= roomSize) return roomSize / 2;
  return Math.min(Math.max(center, viewSize / 2), roomSize - viewSize / 2);
}

export function updateCamera(
  cam: Camera,
  target: { x: number; y: number; vx: number; vy: number },
  view: { w: number; h: number },
  room: { w: number; h: number },
  dt: number,
  snap = false
): void {
  const tx = clampAxis(target.x + (target.vx / MAX_SPEED) * LOOK_AHEAD, view.w, room.w);
  const ty = clampAxis(target.y + (target.vy / MAX_SPEED) * LOOK_AHEAD, view.h, room.h);
  if (snap) {
    cam.x = tx;
    cam.y = ty;
    return;
  }
  const k = 1 - Math.exp(-FOLLOW_RATE * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
}

// --- Screen shake ---------------------------------------------------------------

let shakeIntensity = 0;
let shakeTotal = 0;
let shakeLeft = 0;

/** Shake the view: `intensity` is the peak offset in world px, decaying linearly over `ms`. */
export function screenShake(intensity: number, ms: number): void {
  if (ms <= 0 || intensity <= 0) return;
  // A new shake only replaces the running one if it is stronger than what is left.
  const remaining = shakeTotal > 0 ? shakeIntensity * (shakeLeft / shakeTotal) : 0;
  if (intensity < remaining) return;
  shakeIntensity = intensity;
  shakeTotal = ms;
  shakeLeft = ms;
}

/** Advance the shake timer and return this frame's offset (0,0 when idle). */
export function stepShake(dtMs: number, rand: () => number = Math.random): { x: number; y: number } {
  if (shakeLeft <= 0) return { x: 0, y: 0 };
  shakeLeft = Math.max(0, shakeLeft - dtMs);
  const amp = shakeIntensity * (shakeLeft / shakeTotal);
  return { x: (rand() * 2 - 1) * amp, y: (rand() * 2 - 1) * amp };
}

export function resetShake(): void {
  shakeIntensity = shakeTotal = shakeLeft = 0;
}

/** Zoom and visible world size: at least 8 tiles wide and 6.5 tiles tall are shown. */
export function viewSize(cssW: number, cssH: number): { zoom: number; w: number; h: number } {
  const zoom = Math.min(cssH / (6.5 * TILE), cssW / (8 * TILE));
  return { zoom, w: cssW / zoom, h: cssH / zoom };
}

