// title.test.ts — pure helpers for the title screen.
import { describe, it, expect } from "vitest";
import { titleMenu, moveSelection, flicker } from "./title.js";

describe("titleMenu", () => {
  it("shows RESUME only with a save", () => {
    expect(titleMenu(false)).toEqual(["PLAY", "CREDITS", "SETTINGS", "WANNA KNOW THE DEVELOPER?"]);
    expect(titleMenu(true)).toEqual(["PLAY", "RESUME", "CREDITS", "SETTINGS", "WANNA KNOW THE DEVELOPER?"]);
  });
});

describe("moveSelection", () => {
  it("clamps and ignores other keys", () => {
    expect(moveSelection(0, 3, "ArrowUp")).toBe(0);
    expect(moveSelection(0, 3, "s")).toBe(1);
    expect(moveSelection(2, 3, "ArrowDown")).toBe(2);
    expect(moveSelection(1, 3, "x")).toBeNull();
  });
});

describe("flicker", () => {
  it("stays within 0.25..1", () => {
    for (let t = 0; t < 20000; t += 37) {
      const f = flicker(t, 2);
      expect(f).toBeGreaterThanOrEqual(0.25);
      expect(f).toBeLessThanOrEqual(1);
    }
  });
});
