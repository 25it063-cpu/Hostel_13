// transition.test.ts — unit test for the pure transition alpha helper.
import { describe, it, expect } from "vitest";
import { transitionAlpha, TRANSITION_MS } from "./transition.js";

describe("transitionAlpha", () => {
  it("is 1 at 0 ms, 0 at 400 ms, and always within 0..1", () => {
    expect(TRANSITION_MS).toBe(400);
    expect(transitionAlpha(0)).toBe(1);
    expect(transitionAlpha(400)).toBe(0);
    for (const t of [-100, 0, 50, 200, 399, 400, 1000]) {
      const a = transitionAlpha(t);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
    }
  });
});
