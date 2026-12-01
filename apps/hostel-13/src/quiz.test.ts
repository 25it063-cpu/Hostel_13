// quiz.test.ts — unit tests for the pure quiz selection arithmetic.
// Validates: Requirements 8.4 (arrows or 1–4, then Enter), 8.5 (selection
// always in range, so the app can visually mark it), 8.6 (WASD movement
// never selects).

import { describe, it, expect } from "vitest";
import {
  clampQuizIndex,
  isQuizDigitKey,
  digitToIndex,
  moveQuizSelection,
  handleQuizKey,
  QUIZ_OPTION_COUNT,
} from "./quiz.js";

describe("quiz index clamping", () => {
  it("exposes exactly four options", () => {
    expect(QUIZ_OPTION_COUNT).toBe(4);
  });

  it("clamps any number to 0..3", () => {
    expect(clampQuizIndex(-5)).toBe(0);
    expect(clampQuizIndex(-1)).toBe(0);
    expect(clampQuizIndex(0)).toBe(0);
    expect(clampQuizIndex(3)).toBe(3);
    expect(clampQuizIndex(4)).toBe(3);
    expect(clampQuizIndex(99)).toBe(3);
  });
});

describe("quiz number keys", () => {
  it("accepts only 1–4 as digit selection keys", () => {
    for (const key of ["1", "2", "3", "4"]) {
      expect(isQuizDigitKey(key)).toBe(true);
    }
    for (const key of ["0", "5", "9", "a", "Enter", "ArrowUp"]) {
      expect(isQuizDigitKey(key)).toBe(false);
    }
  });

  it("maps 1–4 to indices 0–3 and everything else to null", () => {
    expect(digitToIndex("1")).toBe(0);
    expect(digitToIndex("2")).toBe(1);
    expect(digitToIndex("3")).toBe(2);
    expect(digitToIndex("4")).toBe(3);
    expect(digitToIndex("0")).toBeNull();
    expect(digitToIndex("5")).toBeNull();
    expect(digitToIndex("e")).toBeNull();
  });
});

describe("quiz arrow navigation", () => {
  it("Up/Left decrease and Down/Right increase, clamped to 0..3", () => {
    expect(moveQuizSelection(2, "ArrowUp")).toBe(1);
    expect(moveQuizSelection(2, "ArrowLeft")).toBe(1);
    expect(moveQuizSelection(2, "ArrowDown")).toBe(3);
    expect(moveQuizSelection(2, "ArrowRight")).toBe(3);
    expect(moveQuizSelection(0, "ArrowUp")).toBe(0); // clamped, no wrap
    expect(moveQuizSelection(3, "ArrowDown")).toBe(3); // clamped, no wrap
  });

  it("non-arrow keys leave the (clamped) selection unchanged", () => {
    expect(moveQuizSelection(2, "w")).toBe(2);
    expect(moveQuizSelection(9, "x")).toBe(3); // clamped
  });
});

describe("quiz key handling", () => {
  it("digit keys jump the selection to that option", () => {
    expect(handleQuizKey(0, "3")).toEqual({ kind: "moved", selected: 2 });
    expect(handleQuizKey(3, "1")).toEqual({ kind: "moved", selected: 0 });
    expect(handleQuizKey(2, "3")).toEqual({ kind: "idle", selected: 2 });
  });

  it("arrow keys move the selection by one, clamped", () => {
    expect(handleQuizKey(0, "ArrowDown")).toEqual({ kind: "moved", selected: 1 });
    expect(handleQuizKey(3, "ArrowRight")).toEqual({ kind: "idle", selected: 3 });
  });

  it("Enter submits the current selection", () => {
    expect(handleQuizKey(2, "Enter")).toEqual({ kind: "submit", selected: 2 });
    expect(handleQuizKey(99, "Enter")).toEqual({ kind: "submit", selected: 3 });
  });

  it("Escape cancels", () => {
    expect(handleQuizKey(1, "Escape")).toEqual({ kind: "cancel", selected: 1 });
  });

  it("WASD and other keys are idle no-ops (Req 8.6)", () => {
    for (const key of ["w", "a", "s", "d", "e", "i", "q"]) {
      const r = handleQuizKey(1, key);
      expect(r.kind).toBe("idle");
      expect(r.selected).toBe(1);
    }
  });
});
