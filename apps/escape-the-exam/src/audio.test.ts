// audio.test.ts — unit test for the pure mute toggle.
import { describe, it, expect } from "vitest";
import { toggleMuted, trackTargets, stepGain } from "./audio.js";

describe("toggleMuted", () => {
  it("flips the mute state", () => {
    expect(toggleMuted(false)).toBe(true);
    expect(toggleMuted(true)).toBe(false);
  });
});

describe("music targets", () => {
  it("plays menu outside the game, ingame in play, chase on top when chased", () => {
    expect(trackTargets({ mode: "title", chased: false })).toEqual({ menu: 1, ingame: 0, chase: 0 });
    expect(trackTargets({ mode: "intro", chased: true })).toEqual({ menu: 1, ingame: 0, chase: 0 });
    expect(trackTargets({ mode: "playing", chased: false })).toEqual({ menu: 0, ingame: 1, chase: 0 });
    expect(trackTargets({ mode: "playing", chased: true }).chase).toBe(1);
  });
  it("steps gain without overshooting", () => {
    expect(stepGain(0, 1, 0.25)).toBe(0.25);
    expect(stepGain(0.9, 1, 0.25)).toBe(1);
    expect(stepGain(0.1, 0, 0.25)).toBe(0);
  });
});
