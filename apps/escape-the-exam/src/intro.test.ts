// intro.test.ts — pure timeline, skip-key and caption helpers for the intro cutscene.
import { describe, it, expect } from "vitest";
import levelJson from "./levels/escape-the-exam.json";
import { INTRO_TOTAL_MS, SCENE_MS, introCaptions, isContinueKey, isSkipKey, sceneAt, titleCardCaption } from "./intro.js";

describe("sceneAt", () => {
  it("starts in scene 0 and walks through all five scenes", () => {
    expect(sceneAt(0)).toEqual({ index: 0, localMs: 0, done: false });
    let t = 0;
    SCENE_MS.forEach((ms, i) => {
      expect(sceneAt(t + 1).index).toBe(i);
      t += ms;
    });
    expect(SCENE_MS).toHaveLength(5);
  });
  it("reports done at the end", () => {
    expect(sceneAt(INTRO_TOTAL_MS).done).toBe(true);
    expect(sceneAt(INTRO_TOTAL_MS - 1).done).toBe(false);
  });
});

describe("isSkipKey", () => {
  it("accepts Space and Escape, not repeats or other keys", () => {
    expect(isSkipKey({ key: " " })).toBe(true);
    expect(isSkipKey({ key: "Escape" })).toBe(true);
    expect(isSkipKey({ key: " ", repeat: true })).toBe(false);
    expect(isSkipKey({ key: "Enter" })).toBe(false);
  });
});

describe("introCaptions", () => {
  it("draws on the level's introLines", () => {
    const c = introCaptions(levelJson.introLines);
    expect(c).toHaveLength(5);
    expect(c[0]).toBe("It is midnight.");
    expect(c[1]).toBe("You fell asleep in the exam hall.");
    expect(c[2]).toBe("The school is not empty.");
    expect(c[3]).toBe("Nobody leaves until every paper is passed.");
    expect(c[4]).toBe("");
  });
  it("falls back when lines are missing", () => {
    expect(introCaptions([])[3]).toMatch(/nobody leaves/i);
  });
});
describe("title card", () => {
  it("captions the goal from the level, with a fallback", () => {
    expect(titleCardCaption(levelJson.introLines)).toBe("Find the gate key. Pass every paper to get out.");
    expect(titleCardCaption([])).toBe("Find the gate key. Pass every paper to get out.");
  });
  it("continues on Enter or Space, never on key-repeat", () => {
    expect(isContinueKey({ key: "Enter" })).toBe(true);
    expect(isContinueKey({ key: " " })).toBe(true);
    expect(isContinueKey({ key: "Enter", repeat: true })).toBe(false);
    expect(isContinueKey({ key: "a" })).toBe(false);
  });
});