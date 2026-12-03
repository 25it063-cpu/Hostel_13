// moments.test.ts — unit tests for the pure room-entry timing helpers.
import { describe, it, expect } from "vitest";
import {
  AJAR,
  EXIT_MS,
  FLICKER_MS,
  PUSH_ZOOM,
  TITLE_MS,
  ajarAmount,
  fadeInAlpha,
  fadeOutAlpha,
  flashAlpha,
  flickerLevel,
  lockShakeX,
  pushZoom,
  stingFor,
  swingAmount,
  titleAlpha,
  titleFor,
} from "./moments.js";

describe("door exit", () => {
  it("swings open, pushes in, then fades to black by EXIT_MS", () => {
    expect(swingAmount(0)).toBe(0);
    expect(swingAmount(1000)).toBe(1);
    expect(pushZoom(0)).toBe(1);
    expect(pushZoom(EXIT_MS)).toBeCloseTo(PUSH_ZOOM);
    expect(fadeOutAlpha(0)).toBe(0);
    expect(fadeOutAlpha(EXIT_MS)).toBe(1);
    expect(fadeInAlpha(0)).toBe(1);
    expect(fadeInAlpha(1000)).toBe(0);
  });
});

describe("title card", () => {
  it("names rooms as PAPER n · NAME", () => {
    expect(titleFor("classroom1")).toBe("PAPER 1 · CLASSROOM 1");
    expect(titleFor("entrance")).toBe("SCHOOL GATE");
  });
  it("fades in, lasts 2 seconds, and is gone after", () => {
    expect(titleAlpha(0)).toBe(0);
    expect(titleAlpha(1000)).toBe(1);
    expect(titleAlpha(TITLE_MS)).toBe(0);
    expect(TITLE_MS).toBe(2000);
  });
  it("cuts out quickly once skipped", () => {
    expect(titleAlpha(1000, 1000)).toBe(1);
    expect(titleAlpha(1300, 1000)).toBe(0);
  });
});

describe("lights and locks", () => {
  it("flicker ends fully lit", () => {
    expect(flickerLevel(0)).toBe(0);
    expect(flickerLevel(FLICKER_MS)).toBe(1);
  });
  it("shake decays to nothing; flash fades; ajar stops at AJAR", () => {
    expect(lockShakeX(10000)).toBe(0);
    expect(flashAlpha(0, 500)).toBe(1);
    expect(flashAlpha(500, 500)).toBe(0);
    expect(ajarAmount(0)).toBe(0);
    expect(ajarAmount(10000)).toBe(AJAR);
  });
});

describe("room stings", () => {
  it("every room has at least one quiet note and unknown rooms fall back", () => {
    for (const id of ["entrance", "classroom1", "library", "classroom2", "office", "exam", "nope"]) {
      const notes = stingFor(id);
      expect(notes.length).toBeGreaterThan(0);
      for (const n of notes) expect(n.gain).toBeLessThanOrEqual(0.06);
    }
    expect(stingFor("library")).not.toEqual(stingFor("office"));
  });
});
