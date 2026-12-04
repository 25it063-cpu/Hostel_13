// ending.ts — post-win sequence: cutscene → summary → credits → Byte → end screen.
// Pure DOM; main.ts supplies the hooks. Helpers at the top are pure and tested.
import { ESCAPE_THE_EXAM_URL, REPO_URL } from "./config.js";
import { fadeThrough } from "./fade.js";

/** Cutscene captions: story-bible ending + the level's win lines + a comedic last beat. */
export function cutsceneLines(winLines: string[]): string[] {
  return [
    "The Checkout Gate unlocks. Thirteen years of paperwork, finally stamped.",
    ...winLines,
    "Your checkout paperwork is complete. One last form remains.",
  ];
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function summaryText(elapsedMs: number, roomsCleared: number, roomsTotal: number): string[] {
  return [`TIME TAKEN  ${formatClock(elapsedMs)}`, `ROOMS CLEARED  ${roomsCleared}/${roomsTotal}`];
}

export function moveIndex(selected: number, count: number, key: string): number | null {
  if (key === "ArrowUp" || key === "w" || key === "W") return Math.max(0, selected - 1);
  if (key === "ArrowDown" || key === "s" || key === "S") return Math.min(count - 1, selected + 1);
  return null;
}

type Block = { h?: string; p?: string; name?: string; big?: string; end?: boolean };
export const CREDITS_BLOCKS: Block[] = [
  { big: "HOSTEL 13" },
  { p: "Thanks for checking out. We think." },
  { h: "THE HUMAN RESPONSIBLE" },
  { name: "Mirdhula", p: "Creator, developer, and the reason this hostel has an unusually complicated management system." },
  { h: "THE DIGITAL ACCOMPLICES" },
  { name: "Kiro", p: "For building the machinery behind this questionable establishment." },
  { name: "Claude", p: "For the code, the ideas, and an unreasonable number of revisions." },
  { name: "ChatGPT", p: "The unpaid therapist who also writes code." },
  { name: "TypeScript · Vite · Wraith Engine", p: "Keeping the nightmares organised since day one." },
  { h: "SOUND & VISUALS" },
  { name: "Music: \"Halloween Music\" by sutton-cinematic, via Pixabay (Pixabay Content License)", p: "Because haunting people in silence is just awkward." },
  { name: "Art & Assets: Character art and images generated with ChatGPT. Intro video generated with Google Omni.", p: "Making this place look considerably better than it deserves." },
  { h: "SPECIAL THANKS" },
  { p: "To everyone who played, explored, got lost, ignored obvious warnings, and somehow made it this far." },
  { p: "You're either brave or terrible at recognising red flags." },
  { h: "A FINAL MESSAGE FROM BYTE" },
  { p: "You made it out?" },
  { p: "Interesting. I was taking bets." },
  { p: "See you at checkout. If there is one." },
  { end: true },
];

/** Sarcastic note shown under the stars for each rating on the feedback pop-up. */
export const RATING_LINES = [
  "1 star: the beds were fine. The ghosts were not.",
  "2 stars: staff were helpful, in a threatening way.",
  "3 stars: would not recommend, would not leave either.",
  "4 stars: a strong 4. The lock on the door added charm.",
  "5 stars: Absolutely loved it. Very relaxing. Please let me out.",
] as const;

export function starsText(n: number): string {
  return Array.from({ length: 5 }, (_, i) => (i < n ? "★" : "☆")).join(" ");
}

const BYTE_LINES = [
  "BYTE: \"Oh, one last thing.\"",
  "\"You didn't actually think this was checkout, did you?\"",
];

const reduced = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface EndingHooks {
  playAgain(): void;
  backToTitle(): void;
}
export interface EndingStart {
  winLines: string[];
  elapsedMs: number;
  roomsCleared: number;
  roomsTotal: number;
}

export function createEnding(hooks: EndingHooks) {
  const root = document.getElementById("ending")!;
  const $ = (id: string) => document.getElementById(id)!;
  const stages = ["end-cut", "end-summary", "end-credits", "end-byte", "end-final"].map($);
  let open = false;
  let skip: (() => void) | null = null;
  let skipFlag = false;
  let rateKey: ((e: KeyboardEvent) => boolean) | null = null;
  let menu: { el: HTMLElement; items: { label: string; run: () => void }[]; selected: number } | null = null;

  const show = (id: string): void => stages.forEach((s) => s.classList.toggle("hidden", s.id !== id));

  function wait(ms: number): Promise<void> {
    if (skipFlag) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, reduced() ? Math.min(ms, 200) : ms);
      skip = () => { clearTimeout(t); resolve(); };
    });
  }

  async function type(el: HTMLElement, text: string, msPerChar = 38): Promise<void> {
    el.textContent = "";
    for (let i = 1; i <= text.length; i++) {
      if (skipFlag || reduced()) { el.textContent = text; return; }
      el.textContent = text.slice(0, i);
      await wait(msPerChar);
    }
  }

  function setMenu(el: HTMLElement, items: { label: string; run: () => void }[]): void {
    el.innerHTML = "";
    menu = { el, items, selected: 0 };
    items.forEach((it, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = it.label;
      b.className = i === 0 ? "selected" : "";
      b.addEventListener("click", () => it.run());
      b.addEventListener("mouseenter", () => { if (menu) { menu.selected = i; paint(); } });
      el.appendChild(b);
    });
  }
  function paint(): void {
    if (!menu) return;
    Array.from(menu.el.children).forEach((c, i) => c.classList.toggle("selected", i === menu!.selected));
  }

  const openUrl = (url: string): void => { window.open(url, "_blank", "noopener,noreferrer"); };
  const close = (then: () => void): void => {
    void fadeThrough(() => { open = false; menu = null; root.classList.add("hidden"); then(); });
  };

  function onKey(e: KeyboardEvent): void {
    if (!open) return;
    if (rateKey && rateKey(e)) { e.preventDefault(); return; }
    if (menu) {
      const next = moveIndex(menu.selected, menu.items.length, e.key);
      if (next !== null) { e.preventDefault(); menu.selected = next; paint(); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); menu.items[menu.selected].run(); }
    } else if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
      e.preventDefault();
      skipFlag = true;
      skip?.();
    }
  }
  window.addEventListener("keydown", onKey);

  async function stage(id: string): Promise<void> {
    skipFlag = false;
    menu = null;
    await fadeThrough(() => show(id));
  }

  async function askRating(): Promise<void> {
    const pop = $("end-popup");
    const starsEl = $("end-stars");
    const note = $("end-rating-note");
    const btn = $("end-popup-btn");
    let n = 0;
    const paintRating = (): void => {
      Array.from(starsEl.children).forEach((c, i) => { c.textContent = i < n ? "★" : "☆"; });
      note.textContent = n ? RATING_LINES[n - 1] : "Click a star or press 1-5, then Enter.";
      btn.textContent = n ? `SUBMIT: ${n} STAR${n === 1 ? "" : "S"}` : "SUBMIT";
    };
    starsEl.innerHTML = "";
    for (let i = 1; i <= 5; i++) {
      const s = document.createElement("button");
      s.type = "button";
      s.setAttribute("aria-label", `${i} star${i === 1 ? "" : "s"}`);
      s.addEventListener("click", () => { n = i; paintRating(); });
      starsEl.appendChild(s);
    }
    paintRating();
    btn.classList.remove("pressed");
    pop.classList.remove("hidden");
    let submitted = false;
    await new Promise<void>((resolve) => {
      const submit = (): void => { if (n > 0) { submitted = true; resolve(); } };
      const onRateKey = (e: KeyboardEvent): boolean => {
        if (e.key >= "1" && e.key <= "5") { n = Number(e.key); paintRating(); return true; }
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { n = Math.min(5, n + 1); paintRating(); return true; }
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") { n = Math.max(1, n - 1); paintRating(); return true; }
        if (e.key === "Enter") { submit(); return true; }
        return false;
      };
      btn.onclick = submit;
      rateKey = onRateKey;
      skip = resolve; // Esc / Space leaves without rating
    });
    rateKey = null;
    btn.onclick = null;
    if (submitted) {
      btn.classList.add("pressed");
      note.textContent = `Thank you. Your ${n}-star review has been filed under "ignored".`;
      skipFlag = false;
      await wait(1800);
    }
  }

  async function runCutscene(lines: string[]): Promise<void> {
    await stage("end-cut");
    const cap = $("end-caption");
    const gate = $("end-gate");
    await wait(600);
    gate.classList.add("opening");
    for (let i = 0; i < lines.length; i++) {
      const last = i === lines.length - 1;
      cap.classList.toggle("punch", last);
      await type(cap, lines[i]);
      await wait(last ? 1000 : 1300);
      skipFlag = false; // a skip press advances one caption
    }
    // Comedic final beat: the player rates the stay (click a star or press 1-5, Enter submits).
    await askRating();
    $("end-popup").classList.add("hidden");
  }

  async function runCredits(): Promise<void> {
    await stage("end-credits");
    const scroll = $("end-credits-scroll");
    scroll.innerHTML = "";
    for (const b of CREDITS_BLOCKS) {
      if (b.end) {
        const f = document.createElement("p");
        f.className = "cr-end";
        f.textContent = "HOSTEL 13 · NO REFUNDS · NO EXCEPTIONS.";
        scroll.appendChild(f);
        continue;
      }
      const mk = (cls: string, text: string): void => {
        const el = document.createElement("p");
        el.className = cls;
        el.textContent = text;
        scroll.appendChild(el);
      };
      if (b.big) mk("cr-big", b.big);
      if (b.h) mk("cr-h", b.h);
      if (b.name) mk("cr-name", b.name);
      if (b.p) mk("cr-p", b.p);
    }
    scroll.style.animation = "none";
    void scroll.offsetHeight;
    scroll.style.animation = "";
    await new Promise<void>((resolve) => {
      const done = (): void => { scroll.removeEventListener("animationend", done); resolve(); };
      scroll.addEventListener("animationend", done);
      skip = done;
      if (reduced()) setTimeout(done, 8000);
    });
  }

  async function runByte(): Promise<void> {
    await stage("end-byte");
    const cap = $("end-byte-caption");
    const img = $("end-byte-img");
    for (const line of BYTE_LINES) {
      await type(cap, line, 45);
      await wait(1800);
    }
    skipFlag = false;
    cap.textContent = "Screen flickers.";
    img.classList.add("flicker");
    await wait(1600);
    await fadeThrough(() => { img.classList.remove("flicker"); cap.textContent = ""; img.style.visibility = "hidden"; });
    await wait(900); // cut to black
    img.style.visibility = "";
  }

  async function showFinal(): Promise<void> {
    await stage("end-final");
    setMenu($("end-final-menu"), [
      { label: "PLAY AGAIN", run: () => close(hooks.playAgain) },
      { label: "PLAY ESCAPE THE EXAM", run: () => openUrl(ESCAPE_THE_EXAM_URL) },
      { label: "STAR / RATE THIS REPO", run: () => openUrl(REPO_URL) },
      { label: "BACK TO TITLE", run: () => close(hooks.backToTitle) },
    ]);
  }

  async function showCredits(): Promise<void> {
    await runCredits();
    await runByte();
    await showFinal();
  }

  async function start(s: EndingStart): Promise<void> {
    open = true;
    root.classList.remove("hidden");
    $("end-caption").textContent = "";
    $("end-gate").classList.remove("opening");
    $("end-popup").classList.add("hidden");
    $("end-popup-btn").classList.remove("pressed");
    await runCutscene(cutsceneLines(s.winLines));

    await stage("end-summary");
    $("end-stats").innerHTML = "";
    for (const t of summaryText(s.elapsedMs, s.roomsCleared, s.roomsTotal)) {
      const p = document.createElement("p");
      p.textContent = t;
      $("end-stats").appendChild(p);
    }
    setMenu($("end-summary-menu"), [
      { label: "PLAY AGAIN", run: () => close(hooks.playAgain) },
      { label: "CREDITS", run: () => void showCredits() },
      { label: "PLAY ESCAPE THE EXAM", run: () => openUrl(ESCAPE_THE_EXAM_URL) },
    ]);
  }

  /** Credits only (from the title screen); returns to `then` afterwards. */
  async function playCredits(then: () => void): Promise<void> {
    open = true;
    await fadeThrough(() => { root.classList.remove("hidden"); });
    await runCredits();
    close(then);
  }

  return { start, playCredits, isOpen: () => open };
}
