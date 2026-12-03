// introVideo.test.ts — caption schedule and skip keys.
import { describe, it, expect } from "vitest";
import { captionAt, isSkipKey } from "./introVideo.js";

const lines = ["alpha line", "beta line", "gamma line"];

describe("captionAt", () => {
  it("shows nothing before 0.3s", () => {
    expect(captionAt(0.1, lines)).toEqual({ index: -1, text: "" });
  });
  it("types the first line from 0.3s", () => {
    const c = captionAt(0.55, lines);
    expect(c.index).toBe(0);
    expect(c.text).toBe("alpha line".slice(0, 10));
    expect(captionAt(0.4, lines).text.length).toBeLessThan(10);
  });
  it("switches lines at 3.3s and 6.6s", () => {
    expect(captionAt(3.3, lines).index).toBe(1);
    expect(captionAt(3.29, lines).index).toBe(0);
    expect(captionAt(6.6, lines).index).toBe(2);
    expect(captionAt(60, lines).text).toBe("gamma line");
  });
});

describe("isSkipKey", () => {
  it("accepts Space and Escape only", () => {
    expect(isSkipKey(" ")).toBe(true);
    expect(isSkipKey("Escape")).toBe(true);
    expect(isSkipKey("Enter")).toBe(false);
  });
});
