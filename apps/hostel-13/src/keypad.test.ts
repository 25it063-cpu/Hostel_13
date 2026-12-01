// keypad.test.ts — unit tests for the pure keypad buffer state machine.
// Validates: Requirements 8.3 (digits and Enter only), 8.6 (movement keys
// are not digits, so they never touch the buffer).

import { describe, it, expect } from "vitest";
import {
  createKeypadBuffer,
  isDigitKey,
  appendDigit,
  backspace,
  canSubmit,
  handleKeypadKey,
} from "./keypad.js";

describe("keypad buffer", () => {
  it("starts empty and cannot submit", () => {
    const buffer = createKeypadBuffer();
    expect(buffer.digits).toBe("");
    expect(canSubmit(buffer)).toBe(false);
  });

  it("appends digits in order (Req 8.3)", () => {
    let buffer = createKeypadBuffer();
    buffer = appendDigit(buffer, "0");
    buffer = appendDigit(buffer, "6");
    buffer = appendDigit(buffer, "1");
    buffer = appendDigit(buffer, "3");
    expect(buffer.digits).toBe("0613");
  });

  it("rejects non-digit keys: letters, symbols, movement, Enter (Req 8.3)", () => {
    const buffer = { digits: "12" };
    for (const key of ["a", "E", "Enter", "Backspace", "ArrowUp", " ", "-", "5a", "10"]) {
      expect(isDigitKey(key)).toBe(false);
    }
    expect(appendDigit(buffer, "a")).toEqual(buffer);
    expect(appendDigit(buffer, "ArrowUp")).toEqual(buffer);
    expect(appendDigit(buffer, "Enter")).toEqual(buffer);
  });

  it("backspace removes the last digit and keeps an empty buffer empty", () => {
    expect(backspace({ digits: "123" }).digits).toBe("12");
    expect(backspace({ digits: "1" }).digits).toBe("");
    expect(backspace({ digits: "" }).digits).toBe("");
  });

  it("a non-empty buffer can be submitted (any length, Req 5.2)", () => {
    expect(canSubmit({ digits: "9" })).toBe(true);
    expect(canSubmit({ digits: "0613" })).toBe(true);
  });
});

describe("keypad key handling", () => {
  it("digit keys update the buffer", () => {
    const r = handleKeypadKey({ digits: "0" }, "7");
    expect(r.kind).toBe("updated");
    expect(r.buffer.digits).toBe("07");
  });

  it("Backspace updates the buffer", () => {
    const r = handleKeypadKey({ digits: "07" }, "Backspace");
    expect(r.kind).toBe("updated");
    expect(r.buffer.digits).toBe("0");
  });

  it("Enter on a non-empty buffer submits the code and resets the buffer", () => {
    const r = handleKeypadKey({ digits: "0613" }, "Enter");
    if (r.kind !== "submit") {
      throw new Error(`expected submit, got ${r.kind}`);
    }
    expect(r.code).toBe("0613");
    expect(r.buffer.digits).toBe("");
  });

  it("Enter on an empty buffer is a no-op (nothing submitted)", () => {
    const r = handleKeypadKey({ digits: "" }, "Enter");
    expect(r.kind).toBe("idle");
  });

  it("Escape cancels and clears the buffer", () => {
    const r = handleKeypadKey({ digits: "123" }, "Escape");
    expect(r.kind).toBe("cancel");
    expect(r.buffer.digits).toBe("");
  });

  it("non-digit, non-control keys are idle no-ops (Req 8.3)", () => {
    for (const key of ["a", "W", "ArrowDown", "e", "-", "."]) {
      const r = handleKeypadKey({ digits: "4" }, key);
      expect(r.kind).toBe("idle");
      expect(r.buffer.digits).toBe("4");
    }
  });

  it("buffer never exceeds the maximum digit cap", () => {
    const long = { digits: "123456789012" }; // KEYPAD_MAX_DIGITS = 12
    const r = handleKeypadKey(long, "9");
    expect(r.kind).toBe("idle");
    expect(r.buffer.digits).toBe("123456789012");
  });
});
