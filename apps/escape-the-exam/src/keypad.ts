// keypad.ts — pure numeric keypad buffer state machine (Requirement 8.3).
// No DOM, no engine imports: testable in isolation. The app (main.ts) feeds
// raw KeyboardEvent.key strings in and dispatches submit_code on submit.

/** Maximum digits the buffer holds; codes may have any number of digits,
 *  so the cap only guards against runaway input. */
export const KEYPAD_MAX_DIGITS = 12;

/** Immutable keypad buffer. */
export interface KeypadBuffer {
  digits: string;
}

export function createKeypadBuffer(): KeypadBuffer {
  return { digits: "" };
}

/** True only for the raw keys "0".."9" — the keypad rejects non-digits. */
export function isDigitKey(key: string): boolean {
  return key.length === 1 && key >= "0" && key <= "9";
}

/** Append a digit key. Non-digits are rejected (no change); the buffer
 *  never exceeds KEYPAD_MAX_DIGITS. */
export function appendDigit(buffer: KeypadBuffer, key: string): KeypadBuffer {
  if (!isDigitKey(key)) return buffer;
  if (buffer.digits.length >= KEYPAD_MAX_DIGITS) return buffer;
  return { digits: buffer.digits + key };
}

/** Backspace removes the last digit; an empty buffer stays empty. */
export function backspace(buffer: KeypadBuffer): KeypadBuffer {
  return { digits: buffer.digits.slice(0, -1) };
}

/** A submission is possible only with at least one digit. */
export function canSubmit(buffer: KeypadBuffer): boolean {
  return buffer.digits.length > 0;
}

/** Result of feeding one key into the keypad. */
export type KeypadKeyResult =
  | { kind: "idle"; buffer: KeypadBuffer }
  | { kind: "updated"; buffer: KeypadBuffer }
  | { kind: "submit"; code: string; buffer: KeypadBuffer }
  | { kind: "cancel"; buffer: KeypadBuffer };

/** Handle one raw key: digits append, Backspace trims, Enter submits the
 *  buffer (resetting it), Escape cancels, everything else is a no-op. */
export function handleKeypadKey(
  buffer: KeypadBuffer,
  key: string
): KeypadKeyResult {
  if (isDigitKey(key)) {
    const next = appendDigit(buffer, key);
    return next === buffer
      ? { kind: "idle", buffer }
      : { kind: "updated", buffer: next };
  }
  if (key === "Backspace") {
    return { kind: "updated", buffer: backspace(buffer) };
  }
  if (key === "Enter") {
    if (!canSubmit(buffer)) return { kind: "idle", buffer };
    return { kind: "submit", code: buffer.digits, buffer: createKeypadBuffer() };
  }
  if (key === "Escape") {
    return { kind: "cancel", buffer: createKeypadBuffer() };
  }
  return { kind: "idle", buffer };
}
