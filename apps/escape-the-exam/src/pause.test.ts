// pause.test.ts — unit tests for the pure pause-menu selection helper.

import { describe, it, expect } from "vitest";
import { handlePauseKey, PAUSE_OPTIONS } from "./pause.js";

describe("handlePauseKey", () => {
  it("lists Resume, Settings, then Quit to Title", () => {
    expect([...PAUSE_OPTIONS]).toEqual(["Resume", "Settings", "Quit to Title"]);
  });

  it("moves down with ArrowDown and S, clamped at the last option", () => {
    expect(handlePauseKey(0, "ArrowDown")).toEqual({ kind: "moved", selected: 1 });
    expect(handlePauseKey(0, "s")).toEqual({ kind: "moved", selected: 1 });
    expect(handlePauseKey(0, "S")).toEqual({ kind: "moved", selected: 1 });
    expect(handlePauseKey(2, "ArrowDown")).toEqual({ kind: "moved", selected: 2 });
  });

  it("moves up with ArrowUp and W, clamped at the first option", () => {
    expect(handlePauseKey(1, "ArrowUp")).toEqual({ kind: "moved", selected: 0 });
    expect(handlePauseKey(1, "w")).toEqual({ kind: "moved", selected: 0 });
    expect(handlePauseKey(1, "W")).toEqual({ kind: "moved", selected: 0 });
    expect(handlePauseKey(0, "ArrowUp")).toEqual({ kind: "moved", selected: 0 });
  });

  it("Enter chooses the selected option", () => {
    expect(handlePauseKey(0, "Enter")).toEqual({ kind: "choose", option: "Resume" });
    expect(handlePauseKey(1, "Enter")).toEqual({ kind: "choose", option: "Settings" });
    expect(handlePauseKey(2, "Enter")).toEqual({ kind: "choose", option: "Quit to Title" });
  });

  it("Escape resumes", () => {
    expect(handlePauseKey(1, "Escape")).toEqual({ kind: "resume" });
  });

  it("ignores other keys, including movement and interact keys", () => {
    for (const key of ["a", "d", "ArrowLeft", "ArrowRight", "e", "i", " "]) {
      expect(handlePauseKey(0, key)).toEqual({ kind: "none" });
    }
  });

  it("clamps an out-of-range selection", () => {
    expect(handlePauseKey(99, "Enter")).toEqual({ kind: "choose", option: "Quit to Title" });
    expect(handlePauseKey(-3, "Enter")).toEqual({ kind: "choose", option: "Resume" });
  });
});
