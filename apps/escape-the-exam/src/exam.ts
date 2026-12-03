// exam.ts — pure marks, grade and answer-key helpers for the exam paper overlay.

export const START_MARKS = 100;
export const RETRY_MARKS = 50;
export const WRONG_PENALTY = 10;
export const ANSWER_SECONDS = 25;

/** Marks after a wrong answer or timeout; never below 0. */
export function applyPenalty(marks: number): number {
  return Math.max(0, marks - WRONG_PENALTY);
}

/** Final grade for the win screen. */
export function gradeFor(marks: number): string {
  if (marks >= 90) return "A+";
  if (marks >= 75) return "A";
  if (marks >= 60) return "B";
  if (marks >= 40) return "C";
  return "PASS (BARELY)";
}

/** "a".."d" (any case) to 0..3, otherwise null. */
export function letterToIndex(key: string): 0 | 1 | 2 | 3 | null {
  if (key.length !== 1) return null;
  const i = key.toLowerCase().charCodeAt(0) - 97;
  return i >= 0 && i <= 3 ? (i as 0 | 1 | 2 | 3) : null;
}

/** Any option index other than the correct one (used to submit a timeout as a wrong answer). */
export function wrongIndexFor(correct: number): 0 | 1 | 2 | 3 {
  return ((correct + 1) % 4) as 0 | 1 | 2 | 3;
}

/** Fraction of the countdown left, 0..1. */
export function timeLeftFraction(remainingMs: number): number {
  return Math.min(1, Math.max(0, remainingMs / (ANSWER_SECONDS * 1000)));
}
