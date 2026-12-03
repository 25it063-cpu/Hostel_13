// audio.test.ts — unit tests for the pure audio helpers.
import { describe, it, expect } from "vitest";
import { toggleMuted, musicVolume } from "./audio.js";

describe("toggleMuted", () => {
  it("flips the mute state", () => {
    expect(toggleMuted(false)).toBe(true);
    expect(toggleMuted(true)).toBe(false);
  });
});

describe("musicVolume", () => {
  it("is lower while ducked", () => {
    expect(musicVolume(true)).toBeLessThan(musicVolume(false));
  });
});
