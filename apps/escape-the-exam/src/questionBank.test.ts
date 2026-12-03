import { describe, it, expect } from "vitest";
import { loadLevel, validateLevel } from "wraith-engine";
import levelJson from "./levels/escape-the-exam.json";
import { parseCsv, parseQuestionBank, buildLevel, SAMPLE_CSV, DOOR_IDS, NOTE_IDS } from "./questionBank.js";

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

  it("builds a valid level without touching the base", () => {
    const before = JSON.stringify(levelJson);
    const qs = parseQuestionBank(SAMPLE_CSV).questions;
    const lvl = buildLevel(levelJson, qs);
    expect(JSON.stringify(levelJson)).toBe(before);
    const used = new Set<string>();
    DOOR_IDS.forEach((id, i) => {
      const lock = obj(lvl, id).lock;
      const q = qs.find((x) => x.question === lock.prompt)!;
      used.add(q.question);
      expect(lock.options[lock.correctIndex]).toBe(q.options[q.correct]);
      expect(obj(lvl, NOTE_IDS[i]).variants[0].text).toContain(q.clue);
      expect(lock.wrongMessage).toBe(obj(levelJson, id).lock.wrongMessage);
    });
    expect(used.size).toBe(6);
    expect(obj(lvl, "note_c1_board").variants[0].text.startsWith("CHAPTER 1 BOARD: ")).toBe(true);
    expect(obj(lvl, "door_office_exit")).toEqual(obj(levelJson, "door_office_exit"));
    const pages = ["note_book_keys", "note_book_tables", "note_book_queries"].map(
      (id) => /page (\d)/.exec(obj(lvl, id).variants[0].text)![1]
    );
    expect(obj(lvl, "door_lib_exit").lock.correctCode).toBe(pages.join(""));
    const loaded = loadLevel(JSON.stringify(lvl));
    expect(validateLevel(loaded).filter((f) => f.severity === "error")).toEqual([]);
  });
});
