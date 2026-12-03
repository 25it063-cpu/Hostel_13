// exam.test.ts — marks, grades and answer-key helpers.
import { describe, it, expect } from "vitest";
import {
  START_MARKS, RETRY_MARKS, ANSWER_SECONDS, applyPenalty, gradeFor, letterToIndex, wrongIndexFor, timeLeftFraction,
} from "./exam.js";

describe("exam", () => {
  it("starts at 100, retries at 50, allows 25 seconds", () => {
    expect([START_MARKS, RETRY_MARKS, ANSWER_SECONDS]).toEqual([100, 50, 25]);
  });
  it("costs 10 marks per wrong answer and floors at 0", () => {
    expect(applyPenalty(100)).toBe(90);
    expect(applyPenalty(5)).toBe(0);
    expect(applyPenalty(0)).toBe(0);
  });
  it("grades by marks left", () => {
    expect(gradeFor(100)).toBe("A+");
    expect(gradeFor(90)).toBe("A+");
    expect(gradeFor(89)).toBe("A");
    expect(gradeFor(75)).toBe("A");
    expect(gradeFor(74)).toBe("B");
    expect(gradeFor(60)).toBe("B");
    expect(gradeFor(59)).toBe("C");
    expect(gradeFor(40)).toBe("C");
    expect(gradeFor(39)).toBe("PASS (BARELY)");
    expect(gradeFor(0)).toBe("PASS (BARELY)");
  });
  it("maps A-D keys and picks a wrong index for timeouts", () => {
    expect(letterToIndex("a")).toBe(0);
    expect(letterToIndex("D")).toBe(3);
    expect(letterToIndex("e")).toBeNull();
    expect(letterToIndex("ab")).toBeNull();
    for (let c = 0; c < 4; c++) expect(wrongIndexFor(c)).not.toBe(c);
  });
  it("clamps the countdown fraction", () => {
    expect(timeLeftFraction(25000)).toBe(1);
    expect(timeLeftFraction(12500)).toBeCloseTo(0.5);
    expect(timeLeftFraction(-5)).toBe(0);
  });
});
