import { describe, it, expect } from "vitest";
import { cutsceneLines, formatClock, summaryText, moveIndex, CREDITS_BLOCKS } from "./ending.js";
import { ESCAPE_THE_EXAM_URL } from "./config.js";
describe("ending", () => {
  it("cutscene wraps win lines with a comedic final beat", () => {
    const l = cutsceneLines(["A", "B"]);
    expect(l.slice(1, 3)).toEqual(["A", "B"]);
    expect(l.length).toBe(4);
  });
  it("formats time and summary", () => {
    expect(formatClock(125000)).toBe("02:05");
    expect(summaryText(61000, 4, 4)).toEqual(["TIME TAKEN  01:01", "ROOMS CLEARED  4/4"]);
  });
  it("clamps menu movement", () => {
    expect(moveIndex(0, 3, "ArrowUp")).toBe(0);
    expect(moveIndex(2, 3, "ArrowDown")).toBe(2);
    expect(moveIndex(0, 3, "x")).toBeNull();
  });
  it("credits end with the footer and url is a string constant", () => {
    expect(CREDITS_BLOCKS[CREDITS_BLOCKS.length - 1].end).toBe(true);
    expect(typeof ESCAPE_THE_EXAM_URL).toBe("string");
  });
});
