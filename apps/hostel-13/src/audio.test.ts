// audio.test.ts — unit test for the pure mute toggle.
import { describe, it, expect } from "vitest";
import { toggleMuted } from "./audio.js";

describe("toggleMuted", () => {
  it("flips the mute state", () => {
    expect(toggleMuted(false)).toBe(true);
    expect(toggleMuted(true)).toBe(false);
  });
});
