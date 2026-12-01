// quiz.ts — pure four-option multiple-choice quiz selection logic
// (Requirements 8.4, 8.5). No DOM, no engine imports: testable in isolation.
// The app (main.ts) feeds raw KeyboardEvent.key strings in and dispatches
// submit_answer with the selected index.

export const QUIZ_OPTION_COUNT = 4 as const;

export type QuizIndex = 0 | 1 | 2 | 3;

/** Clamp any number into the valid option range 0..3. */
export function clampQuizIndex(index: number): QuizIndex {
  if (index < 0) return 0;
  if (index > QUIZ_OPTION_COUNT - 1) return 3;
  return index as QuizIndex;
}

/** True only for the raw keys "1".."4" (number-key selection). */
export function isQuizDigitKey(key: string): boolean {
  return key.length === 1 && key >= "1" && key <= "4";
}

/** Map "1".."4" to 0..3; anything else returns null. */
export function digitToIndex(key: string): QuizIndex | null {
  if (!isQuizDigitKey(key)) return null;
  return clampQuizIndex(Number(key) - 1);
}

/** True for the arrow keys used to move the quiz selection. */
export function isQuizArrowKey(key: string): boolean {
  return (
    key === "ArrowUp" ||
    key === "ArrowDown" ||
    key === "ArrowLeft" ||
    key === "ArrowRight"
  );
}

/** Move the selection by one option in the arrow's direction, clamped to
 *  0..3 (never wraps). Up/Left decrease, Down/Right increase. */
export function moveQuizSelection(
  current: number,
  key: string
): QuizIndex {
  switch (key) {
    case "ArrowUp":
    case "ArrowLeft":
      return clampQuizIndex(current - 1);
    case "ArrowDown":
    case "ArrowRight":
      return clampQuizIndex(current + 1);
    default:
      return clampQuizIndex(current);
  }
}

/** Result of feeding one key into the quiz. */
export type QuizKeyResult =
  | { kind: "idle"; selected: QuizIndex }
  | { kind: "moved"; selected: QuizIndex }
  | { kind: "submit"; selected: QuizIndex }
  | { kind: "cancel"; selected: QuizIndex };

/** Handle one raw key: 1–4 jump to that option, arrows move (clamped),
 *  Enter submits the current selection, Escape cancels, everything else
 *  is a no-op. */
export function handleQuizKey(
  current: number,
  key: string
): QuizKeyResult {
  const digit = digitToIndex(key);
  if (digit !== null) {
    return digit === clampQuizIndex(current)
      ? { kind: "idle", selected: digit }
      : { kind: "moved", selected: digit };
  }
  if (isQuizArrowKey(key)) {
    const next = moveQuizSelection(current, key);
    return next === clampQuizIndex(current)
      ? { kind: "idle", selected: next }
      : { kind: "moved", selected: next };
  }
  if (key === "Enter") {
    return { kind: "submit", selected: clampQuizIndex(current) };
  }
  if (key === "Escape") {
    return { kind: "cancel", selected: clampQuizIndex(current) };
  }
  return { kind: "idle", selected: clampQuizIndex(current) };
}
