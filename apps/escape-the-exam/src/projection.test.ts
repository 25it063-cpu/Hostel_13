import { describe, it, expect } from "vitest";
import { project, unprojectFloor, SQUASH } from "./projection.js";

describe("project", () => {
  it("squashes the floor plane vertically", () => {
    expect(project(10, 100)).toEqual({ x: 10, y: 100 * SQUASH });
  });
  it("draws height upward", () => {
    expect(project(10, 100, 50).y).toBe(100 * SQUASH - 50);
  });
  it("round-trips floor points", () => {
    const p = project(7, 123);
    const q = unprojectFloor(p.x, p.y);
    expect(q.x).toBe(7);
    expect(q.y).toBeCloseTo(123);
  });
});
