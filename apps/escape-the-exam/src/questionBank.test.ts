import { describe, it, expect } from "vitest";
import { loadLevel, validateLevel } from "wraith-engine";
import levelJson from "./levels/escape-the-exam.json";
import { parseCsv, parseQuestionBank, buildLevel, splitCounts, SAMPLE_CSV, DOOR_IDS, NOTE_IDS, MAX_QUESTIONS, type BankQuestion } from "./questionBank.js";

const obj = (lvl: any, id: string) => lvl.rooms.flatMap((r: any) => r.objects).find((o: any) => o.id === id);

describe("question bank", () => {
  it("parses quoted commas, escaped quotes and CRLF", () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,2,3\r\n')).toEqual([["a", "b,c", 'd "e"'], ["1", "2", "3"]]);
  });

  it("accepts the sample CSV", () => {
    const r = parseQuestionBank(SAMPLE_CSV);
    expect(r.errors).toEqual([]);
    expect(r.questions).toHaveLength(7);
    expect(r.questions[1].hint).toBe("Check the board nearby");
  });

  it("reports errors by row and enforces the minimum", () => {
    const csv = "question,A,B,C,D,correct,clue,hint\nQ?,a,b,c,d,E,clue,\nQ2?,a,b,c,d,A,,\n";
    const r = parseQuestionBank(csv);
    expect(r.errors).toContain("row 2: correct must be A, B, C or D");
    expect(r.errors).toContain("row 3: clue must not be empty");
    expect(r.errors.some((e) => e.startsWith("Need at least 6"))).toBe(true);
  });

  const many = (n: number): BankQuestion[] =>
    Array.from({ length: n }, (_, i) => ({
      question: `Q${i}?`,
      options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`] as BankQuestion["options"],
      correct: i % 4,
      clue: `clue ${i}`,
      hint: `hint ${i}`,
    }));
  it("splits evenly with extras to the earlier doors", () => {
    expect(splitCounts(20, 6)).toEqual([4, 4, 3, 3, 3, 3]);
    expect(splitCounts(6, 6)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(splitCounts(30, 6)).toEqual([5, 5, 5, 5, 5, 5]);
  });
  it("uses all questions, shuffles options, numbers the clues, and keeps the base intact", () => {
    const before = JSON.stringify(levelJson);
    const qs = many(20);
    const { level: lvl, batches } = buildLevel(levelJson, qs);
    expect(JSON.stringify(levelJson)).toBe(before);
    expect(DOOR_IDS.map((d) => batches[d].length)).toEqual([4, 4, 3, 3, 3, 3]);
    const used = new Set<string>();
    DOOR_IDS.forEach((id, i) => {
      const lock = obj(lvl, id).lock;
      expect(lock.prompt).toBe(batches[id][0].prompt);
      expect(lock.correctIndex).toBe(batches[id][0].correctIndex);
      expect(lock.wrongMessage).toBe(obj(levelJson, id).lock.wrongMessage);
      const text = [obj(lvl, NOTE_IDS[i]).variants[0].text].flat().join(" ");
      expect(text.startsWith(obj(levelJson, NOTE_IDS[i]).variants[0].text.split(":")[0] + ":")).toBe(true);
      batches[id].forEach((it, k) => {
        const q = qs.find((x) => x.question === it.prompt)!;
        used.add(q.question);
        expect(it.options[it.correctIndex]).toBe(q.options[q.correct]);
        expect([...it.options].sort()).toEqual([...q.options].sort());
        expect(text).toContain(`Q${k + 1}: ${q.clue}`);
      });
    });
    expect(used.size).toBe(20);
    expect(obj(lvl, "door_office_exit")).toEqual(obj(levelJson, "door_office_exit"));
    const pages = ["note_book_keys", "note_book_tables", "note_book_queries"].map(
      (id) => /page (\d)/.exec(obj(lvl, id).variants[0].text)![1]
    );
    expect(obj(lvl, "door_lib_exit").lock.correctCode).toBe(pages.join(""));
    const loaded = loadLevel(JSON.stringify(lvl));
    expect(validateLevel(loaded).filter((f) => f.severity === "error")).toEqual([]);
  });
  it("pages long notes and caps at the maximum", () => {
    const { level: lvl, batches } = buildLevel(levelJson, many(40));
    expect(DOOR_IDS.reduce((n, d) => n + batches[d].length, 0)).toBe(MAX_QUESTIONS);
    expect(Array.isArray(obj(lvl, NOTE_IDS[0]).variants[0].text)).toBe(true);
    expect(obj(lvl, NOTE_IDS[0]).variants[0].text).toHaveLength(3);
    expect(validateLevel(loadLevel(JSON.stringify(lvl))).filter((f) => f.severity === "error")).toEqual([]);
  });
  it("works with exactly the minimum", () => {
    const { batches } = buildLevel(levelJson, many(6));
    expect(DOOR_IDS.map((d) => batches[d].length)).toEqual([1, 1, 1, 1, 1, 1]);
  });
});