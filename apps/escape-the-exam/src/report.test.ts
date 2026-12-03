// report.test.ts — report card maths and grades.
import { describe, it, expect } from "vitest";
import { buildReport, gradeForPercent, INVIGILATOR_REMARKS, TEACHER_REMARKS } from "./report.js";
import { HOSTEL13_URL, REPO_URL } from "./constants.js";
const base = { correct: 0, wrong: 0, hints: 0, caught: 0, elapsedMs: 0 };
describe("report", () => {
  it("uses the number of questions actually asked", () => {
    const r = buildReport({ ...base, asked: 3, correct: 3, wrong: 1 });
    expect(r.total).toBe(30);
    expect(r.scored).toBe(20);
    expect(r.percent).toBe(67);
    const r2 = buildReport({ ...base, asked: 8, correct: 8 });
    expect(r2.total).toBe(80);
    expect(r2.percent).toBe(100);
  });
  it("never scores below zero and handles no questions", () => {
    expect(buildReport({ ...base, asked: 1, correct: 1, wrong: 5 }).scored).toBe(0);
    expect(buildReport({ ...base, asked: 0 }).percent).toBe(100);
  });
  it("maps percentages to grades", () => {
    expect([100, 90, 89, 80, 65, 50, 35, 34, 0].map(gradeForPercent)).toEqual(["A+", "A+", "A", "A", "B", "C", "D", "F", "F"]);
  });
  it("has remarks for every grade", () => {
    for (const g of ["A+", "A", "B", "C", "D", "F"] as const) {
      expect(INVIGILATOR_REMARKS[g].length).toBeGreaterThan(0);
      expect(TEACHER_REMARKS[g].length).toBeGreaterThan(0);
    }
  });
  it("link constants are set", () => {
    expect([HOSTEL13_URL, REPO_URL]).toEqual(["https://hostel-13.vercel.app/", "https://github.com/25it063-cpu/Hostel_13"]);
  });
});
