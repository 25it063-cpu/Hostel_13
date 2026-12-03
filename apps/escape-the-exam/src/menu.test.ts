// menu.test.ts — pure helpers behind the title/menu flow: settings, save/resume, credits scroll.
import { describe, it, expect } from "vitest";
import { parseSettings, DEFAULT_SETTINGS } from "./settings.js";
import { parseSave, writeSave, readSave, clearSave, SAVE_KEY } from "./save.js";
import { CREDITS_LINES, creditsOffset } from "./credits.js";
import { lampFlicker } from "./titleScene.js";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const rooms = ["a", "b"];
const state = { currentRoomId: "b", flags: { x: true }, inventory: ["key"] } as never;

describe("settings", () => {
  it("falls back to defaults for missing or corrupt data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{nope")).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps volumes to 0..1 and reads mute", () => {
    expect(parseSettings('{"music":5,"sound":-2,"muted":true}')).toEqual({ music: 1, sound: 0, muted: true });
  });
});

describe("save/resume", () => {
  it("round-trips engine state and marks", () => {
    const s = memory();
    expect(writeSave(s, { state, marks: 70 })).toBe(true);
    expect(readSave(s, rooms)).toEqual({ v: 1, state, marks: 70 });
  });
  it("clearSave removes it", () => {
    const s = memory();
    writeSave(s, { state, marks: 70 });
    clearSave(s);
    expect(s.getItem(SAVE_KEY)).toBeNull();
    expect(readSave(s, rooms)).toBeNull();
  });
  it("rejects corrupt, wrong-version and unknown-room saves", () => {
    expect(parseSave("{", rooms)).toBeNull();
    expect(parseSave('{"v":2,"state":{"currentRoomId":"a"},"marks":5}', rooms)).toBeNull();
    expect(parseSave('{"v":1,"state":{"currentRoomId":"zzz"},"marks":5}', rooms)).toBeNull();
    expect(parseSave('{"v":1,"state":{"currentRoomId":"a"},"marks":"x"}', rooms)).toBeNull();
  });
  it("tolerates missing storage", () => {
    expect(writeSave(null, { state, marks: 1 })).toBe(false);
    expect(readSave(null, rooms)).toBeNull();
  });
});

describe("credits", () => {
  it("names the creator, the tools and the sound department", () => {
    const text = CREDITS_LINES.map((l) => l.text).join("\n");
    for (const s of ["Mirdhula", "Kiro", "Claude", "TypeScript", "Wraith Engine", "SOUND DEPARTMENT", "THE END."]) {
      expect(text).toContain(s);
    }
    expect(CREDITS_LINES[0]).toEqual({ text: "ESCAPE THE EXAM", kind: "title" });
  });
  it("scrolls upward slowly from below the view and loops", () => {
    expect(creditsOffset(0, 600, 800)).toBe(600);
    expect(creditsOffset(1000, 600, 800)).toBeLessThan(600);
    expect(creditsOffset(1000, 600, 800)).toBeGreaterThan(550);
    const loop = ((600 + 800) / 38) * 1000;
    expect(creditsOffset(loop + 1, 600, 800)).toBeGreaterThan(590);
  });
});

describe("title lamp", () => {
  it("stays within 0..1", () => {
    for (let t = 0; t < 200; t += 0.037) {
      const f = lampFlicker(t);
      expect(f).toBeGreaterThan(0);
      expect(f).toBeLessThanOrEqual(1);
    }
  });
});
