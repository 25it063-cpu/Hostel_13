// report.ts — pure report-card maths: marks, percentage, grade and remarks.
import { WRONG_PENALTY } from "./exam.js";
export type Grade = "A+" | "A" | "B" | "C" | "D" | "F";
/** Raw counts gathered during the run. `asked` is the number of distinct questions actually shown. */
export interface RunStats {
  asked: number;
  correct: number;
  wrong: number;
  hints: number;
  caught: number;
  elapsedMs: number;
}
export interface Report extends RunStats {
  total: number;
  scored: number;
  percent: number;
  grade: Grade;
  invigilator: string;
  teacher: string;
}
/** Marks per question; a wrong answer or timeout costs the same, matching the in-game penalty. */
export const MARKS_PER_QUESTION = WRONG_PENALTY;
export function gradeForPercent(p: number): Grade {
  if (p >= 90) return "A+";
  if (p >= 80) return "A";
  if (p >= 65) return "B";
  if (p >= 50) return "C";
  if (p >= 35) return "D";
  return "F";
}
export const INVIGILATOR_REMARKS: Record<Grade, string> = {
  "A+": "Suspiciously perfect. I am checking your sleeves.",
  A: "Impressive. I almost enjoyed supervising you.",
  B: "Solid. Not memorable, but solid.",
  C: "You passed. The paper is relieved. So am I.",
  D: "That was less an answer sheet, more a cry for help.",
  F: "Congratulations on escaping. The marks did not come with you.",
};
export const TEACHER_REMARKS: Record<Grade, string> = {
  "A+": "Outstanding. Please stop making the rest of the class look bad.",
  A: "Very good work. Keep it up, and maybe sleep occasionally.",
  B: "Good effort. Room to improve, like most rooms in this school.",
  C: "Satisfactory. Barely. Read the notes next time.",
  D: "Needs improvement. The notes were on the walls. Literally.",
  F: "See me after class. Bring a parent and a better excuse.",
};
export function buildReport(s: RunStats): Report {
  const total = s.asked * MARKS_PER_QUESTION;
  const scored = Math.min(total, Math.max(0, total - s.wrong * MARKS_PER_QUESTION));
  const percent = total > 0 ? Math.round((scored / total) * 100) : 100;
  const grade = gradeForPercent(percent);
  return { ...s, total, scored, percent, grade, invigilator: INVIGILATOR_REMARKS[grade], teacher: TEACHER_REMARKS[grade] };
}
