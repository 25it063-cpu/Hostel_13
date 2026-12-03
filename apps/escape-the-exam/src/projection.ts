// projection.ts — oblique "dollhouse" projection used by the renderer only.
// World space (x, y on the floor, height above it) maps to screen space with a
// vertical squash on the floor plane and a height offset that draws tall things upward.

/** Vertical squash of the floor plane (1 = flat top-down). */
export const SQUASH = 0.8;

/** World (x, y, height) to projected (x, y). `height` is in the same px units as x and y. */
export function project(x: number, y: number, height = 0): { x: number; y: number } {
  return { x, y: y * SQUASH - height };
}

/** Inverse for points on the floor (height 0). */
export function unprojectFloor(x: number, sy: number): { x: number; y: number } {
  return { x, y: sy / SQUASH };
}
