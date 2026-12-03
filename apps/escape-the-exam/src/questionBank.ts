// questionBank.ts — CSV question banks: parse, validate, and build a level in memory
// from the base level JSON (the JSON file itself is never changed). Pure; no DOM.

export const MIN_QUESTIONS = 6;
export const MAX_QUESTIONS = 30;
export const DEFAULT_HINT = "Check the board nearby";

export const DOOR_IDS = [
  "door_c1_alcove",
  "door_c1_exit",
  "door_c2_alcove",
  "door_c2_exit",
  "door_exam_drawer",
  "door_exam_gate",
] as const;
export const NOTE_IDS = [
  "note_c1_board",
  "note_c1_notes",
  "note_c2_er",
  "note_c2_norm",
  "note_exam_rules",
  "note_exam_sheet",
] as const;
export const BOOK_NOTE_IDS = ["note_book_keys", "note_book_tables", "note_book_queries"] as const;
export const LIBRARY_DOOR_ID = "door_lib_exit";

export const SAMPLE_CSV = `question,A,B,C,D,correct,clue,hint
Which key uniquely identifies each row in a table?,Foreign key,Primary key,Skeleton key,Monkey key,B,A PRIMARY KEY uniquely identifies each row in a table.,The Chapter 1 Board explains keys.
A row in a table is also called a...?,Attribute,Schema,Tuple,Index,C,A row is a TUPLE. A column is an ATTRIBUTE.,
"In an ER diagram, a rectangle represents a(n)...?",Relationship,Entity,Attribute,Teacher,B,"An ENTITY is a rectangle, an ATTRIBUTE is an oval.",The ER Board says what each shape means.
Which normal form removes partial dependency?,1NF,3NF,2NF,BCNF,C,2NF removes partial dependency.,
"In ACID, what does the 'A' stand for?",Atomicity,Availability,Authority,Absence,A,"Transactions follow ACID: Atomicity, Consistency, Isolation, Durability.",
Which command makes changes permanent?,ROLLBACK,COMMIT,UNDO,Hope,B,COMMIT saves changes permanently.,
Which SQL command reads data?,SELECT,INSERT,DROP,GRANT,A,SELECT reads data from a table.,
`;

export interface BankQuestion {
  question: string;
  options: [string, string, string, string];
  correct: number; // 0-3
  clue: string;
  hint: string;
}
export interface ParseResult {
  questions: BankQuestion[];
  errors: string[]; // "row 4: correct must be A, B, C or D"
}

/** RFC-4180-style parser: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const REQUIRED = ["question", "a", "b", "c", "d", "correct", "clue"];

export function parseQuestionBank(text: string): ParseResult {
  const rows = parseCsv(text);
  const questions: BankQuestion[] = [];
  const errors: string[] = [];
  if (rows.length === 0 || rows.every((r) => r.every((c) => c.trim() === ""))) {
    return { questions, errors: ["The file is empty."] };
  }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) {
    return { questions, errors: [`row 1: missing column(s): ${missing.join(", ")}`] };
  }
  const col = (name: string): number => header.indexOf(name);
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (cells.every((c) => c.trim() === "")) continue;
    const get = (name: string): string => (cells[col(name)] ?? "").trim();
    const n = r + 1;
    const empty = REQUIRED.filter((c) => c !== "correct" && get(c) === "");
    if (empty.length) {
      errors.push(`row ${n}: ${empty.map((c) => (c.length === 1 ? c.toUpperCase() : c)).join(", ")} must not be empty`);
      continue;
    }
    const letter = get("correct").toUpperCase();
    if (!/^[ABCD]$/.test(letter)) {
      errors.push(`row ${n}: correct must be A, B, C or D`);
      continue;
    }
    const opts = [get("a"), get("b"), get("c"), get("d")];
    if (new Set(opts.map((o) => o.toLowerCase())).size < 4) {
      errors.push(`row ${n}: the four options must be different`);
      continue;
    }
    questions.push({
      question: get("question"),
      options: opts as BankQuestion["options"],
      correct: "ABCD".indexOf(letter),
      clue: get("clue"),
      hint: col("hint") >= 0 && get("hint") ? get("hint") : DEFAULT_HINT,
    });
  }
  if (questions.length < MIN_QUESTIONS) {
    errors.push(`Need at least ${MIN_QUESTIONS} valid questions, found ${questions.length}.`);
  }
  return { questions, errors };
}

export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function findObject(level: Json, id: string): Json {
  for (const room of level.rooms) {
    const o = (room.objects ?? []).find((x: Json) => x.id === id);
    if (o) return o;
  }
  throw new Error(`Base level has no object "${id}".`);
}

/** One question as the player sees it (options already shuffled). */
export interface QuizItem {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  hint: string;
  clue: string;
}
export interface BuiltBank {
  level: Json;
  /** Door id -> its questions in play order. The level's own lock holds the first one. */
  batches: Record<string, QuizItem[]>;
}
/** How many questions will actually be used (all of them, up to MAX_QUESTIONS). */
export const usedCount = (n: number): number => Math.min(n, MAX_QUESTIONS);
/** Split n questions over `doors` doors as evenly as possible; extras go to the earlier doors. */
export function splitCounts(n: number, doors: number): number[] {
  return Array.from({ length: doors }, (_, i) => Math.floor(n / doors) + (i < n % doors ? 1 : 0));
}
/** Returns a new level plus the per-door question batches; `base` is not modified. */
export function buildLevel(base: unknown, questions: readonly BankQuestion[], rng: () => number = Math.random): BuiltBank {
  if (questions.length < MIN_QUESTIONS) throw new Error(`Need at least ${MIN_QUESTIONS} questions.`);
  const level: Json = JSON.parse(JSON.stringify(base));
  const picked = shuffle(questions.slice(0, MAX_QUESTIONS), rng);
  const counts = splitCounts(picked.length, DOOR_IDS.length);
  const batches: Record<string, QuizItem[]> = {};
  let at = 0;
  DOOR_IDS.forEach((doorId, d) => {
    const items: QuizItem[] = picked.slice(at, at + counts[d]).map((q) => {
      const order = shuffle([0, 1, 2, 3], rng);
      return {
        prompt: q.question,
        options: order.map((k) => q.options[k]) as QuizItem["options"],
        correctIndex: order.indexOf(q.correct),
        hint: q.hint,
        clue: q.clue,
      };
    });
    at += counts[d];
    batches[doorId] = items;
    // The engine only knows one question per door: give it the first (used for the single final unlock).
    const lock = findObject(level, doorId).lock;
    lock.prompt = items[0].prompt;
    lock.options = items[0].options;
    lock.correctIndex = items[0].correctIndex;
    lock.hint = items[0].hint;
    // The note gets every clue, numbered, two per page (the dialog pages through an array).
    const variant = findObject(level, NOTE_IDS[d]).variants[0];
    const colon = String(variant.text).indexOf(":");
    const prefix = colon >= 0 ? String(variant.text).slice(0, colon + 1) : "";
    const clues = items.map((it, k) => `Q${k + 1}: ${it.clue}`);
    const pages: string[] = [];
    for (let k = 0; k < clues.length; k += 2) pages.push([prefix, ...clues.slice(k, k + 2)].filter(Boolean).join(" "));
    variant.text = pages.length === 1 ? pages[0] : pages;
  });
  const pages = BOOK_NOTE_IDS.map(() => 1 + Math.floor(rng() * 9));
  BOOK_NOTE_IDS.forEach((id, i) => {
    const variant = findObject(level, id).variants[0];
    variant.text = String(variant.text).replace(/page \d+/, `page ${pages[i]}`);
  });
  findObject(level, LIBRARY_DOOR_ID).lock.correctCode = pages.join("");
  return { level, batches };
}