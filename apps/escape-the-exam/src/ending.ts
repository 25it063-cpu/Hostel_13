// ending.ts — post-win flow: report card, credits, end screen. Self-contained DOM overlay;
// nothing here restarts the game or returns to the title unless the player picks a button.
import { CREDITS_LINES, CREDITS_SPEED, creditsOffset } from "./credits.js";
import { HOSTEL13_URL, REPO_URL } from "./constants.js";
import { formatElapsed } from "./ui.js";
import type { Report } from "./report.js";
import { stampThud } from "./sfx.js";

export interface EndingHooks {
  onPlayAgain(): void;
  onBackToTitle(): void;
}
export interface Ending {
  show(report: Report): void;
  hide(): void;
  active(): boolean;
}

const CSS = `
#ending { position: fixed; inset: 0; z-index: 150; display: none; color: #f4f0e4; font-family: monospace;
  background: radial-gradient(ellipse at center, #2a1d14 0%, #0d0805 80%); }
#ending.on { display: block; }
#ending .stage { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; flex-direction: column; gap: 1rem; }
#ending .stage.on { display: flex; }
#ending .card { position: relative; width: min(30rem, 92vw); padding: 1.6rem 2rem; color: #2b2118; background: #f3ead2;
  background-image: repeating-linear-gradient(transparent 0 27px, rgba(70,110,170,0.25) 27px 28px);
  box-shadow: 0 18px 50px rgba(0,0,0,0.7); transform: rotate(-1.2deg); }
#ending .card h2 { margin: 0 0 0.8rem; text-align: center; letter-spacing: 0.2em; border-bottom: 2px solid #2b2118; padding-bottom: 0.4rem; }
#ending .row { display: flex; justify-content: space-between; line-height: 28px; }
#ending .row b { font-weight: 700; }
#ending .remark { margin: 0.6rem 0 0; line-height: 1.4; font-style: italic; }
#ending .teacher { margin: 0.5rem 0 0; line-height: 1.4; }
#ending .stamp { position: absolute; right: 1.2rem; top: 3.4rem; font-size: 4.2rem; font-weight: 900; color: #c8201e;
  border: 0.4rem solid #c8201e; border-radius: 0.6rem; padding: 0 1rem; opacity: 0; mix-blend-mode: multiply;
  transform: rotate(-14deg) scale(3); pointer-events: none; }
#ending .stamp.hit { opacity: 0.88; transform: rotate(-14deg) scale(1); transition: transform 180ms ease-in, opacity 120ms; }
#ending .card.shake { animation: end-shake 420ms; }
@keyframes end-shake { 0%,100% { transform: rotate(-1.2deg); } 20% { transform: translate(-8px, 4px) rotate(-2deg); }
  40% { transform: translate(7px, -4px) rotate(-0.4deg); } 60% { transform: translate(-5px, 3px) rotate(-1.8deg); } 80% { transform: translate(3px, -2px) rotate(-1deg); } }
#ending .btn { min-width: 260px; padding: 10px 24px; font: inherit; font-size: 1.15rem; letter-spacing: 0.12em; color: #f4f0e4;
  background: rgba(10,14,28,0.55); border: 2px dashed rgba(244,240,228,0.55); border-radius: 6px; cursor: pointer; }
#ending .btn:hover, #ending .btn:focus-visible { outline: none; background: rgba(244,240,228,0.16); border-style: solid; border-color: #fff; }
#ending .btn[hidden] { display: none; }
#ending .roll { position: absolute; left: 0; right: 0; top: 0; padding: 0 1rem; text-align: center; }
#ending .roll p { margin: 0.35rem auto; max-width: 36rem; font-size: 1.1rem; line-height: 1.6; white-space: pre-wrap; }
#ending .roll .c-title { font-size: clamp(1.6rem, 6vw, 3.6rem); max-width: none; white-space: nowrap; letter-spacing: 0.12em; color: #fff; }
#ending .roll .c-h { font-size: 2rem; letter-spacing: 0.15em; color: #fff; margin-top: 1rem; }
#ending .roll .c-end { font-size: 3.4rem; letter-spacing: 0.12em; color: #fff; }
#ending .roll .c-gap { height: 2.5rem; }
#ending h1 { margin: 0 0 0.6rem; letter-spacing: 0.15em; }
`;

export function createEnding(hooks: EndingHooks): Ending {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement("div");
  root.id = "ending";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Exam results");
  root.innerHTML = `
    <section class="stage" id="end-report"><div class="card" id="end-card"><h2>REPORT CARD</h2>
      <div id="end-rows"></div><div class="stamp" id="end-stamp"></div>
      <p class="remark" id="end-inv"></p><p class="teacher" id="end-teacher"></p></div>
      <button class="btn" id="end-continue" type="button" hidden>CONTINUE</button></section>
    <section class="stage" id="end-credits"><div class="roll" id="end-roll"></div></section>
    <section class="stage" id="end-final"><h1>THE END</h1>
      <button class="btn" id="end-again" type="button">PLAY AGAIN</button>
      <button class="btn" id="end-h13" type="button">PLAY HOSTEL 13</button>
      <button class="btn" id="end-repo" type="button">STAR / RATE THIS REPO</button>
      <button class="btn" id="end-title" type="button">BACK TO TITLE</button></section>`;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement>(id: string): T => root.querySelector<T>("#" + id)!;
  const reduced = (): boolean =>
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const roll = $("end-roll");
  for (const line of CREDITS_LINES) {
    const p = document.createElement("p");
    p.textContent = line.text;
    if (line.kind) p.className = `c-${line.kind}`;
    if (line.kind === "gap") p.innerHTML = "&nbsp;";
    roll.appendChild(p);
  }

  let isActive = false;
  let raf = 0;
  const timers: number[] = [];
  const later = (fn: () => void, ms: number): void => void timers.push(window.setTimeout(fn, ms));
  function stage(id: "end-report" | "end-credits" | "end-final"): void {
    for (const s of root.querySelectorAll(".stage")) s.classList.toggle("on", s.id === id);
  }
  function clear(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    while (timers.length) clearTimeout(timers.pop());
  }

  function playCredits(): void {
    stage("end-credits");
    const view = root;
    const start = performance.now();
    const travel = (): number => view.clientHeight + roll.offsetHeight;
    const tick = (now: number): void => {
      const elapsed = now - start;
      roll.style.transform = `translateY(${creditsOffset(elapsed, view.clientHeight, roll.offsetHeight)}px)`;
      if ((elapsed / 1000) * CREDITS_SPEED >= travel()) {
        raf = 0;
        showFinal();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function showFinal(): void {
    stage("end-final");
    $<HTMLButtonElement>("end-again").focus();
  }

  function show(r: Report): void {
    clear();
    isActive = true;
    root.classList.add("on");
    stage("end-report");
    const rows: [string, string][] = [
      ["Marks", `${r.scored} / ${r.total}`],
      ["Percentage", `${r.percent}%`],
      ["Questions correct", String(r.correct)],
      ["Questions wrong", String(r.wrong)],
      ["Hints used", String(r.hints)],
      ["Caught by Hall Monitor", `${r.caught} time${r.caught === 1 ? "" : "s"}`],
      ["Time taken", formatElapsed(r.elapsedMs)],
    ];
    $("end-rows").innerHTML = rows.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join("");
    $("end-inv").textContent = "";
    $("end-teacher").textContent = "";
    const stamp = $("end-stamp");
    stamp.className = "stamp";
    stamp.textContent = r.grade;
    const card = $("end-card");
    const cont = $<HTMLButtonElement>("end-continue");
    cont.hidden = true;
    later(() => {
      stamp.classList.add("hit");
      stampThud();
      if (!reduced()) {
        card.classList.remove("shake");
        void card.offsetWidth;
        card.classList.add("shake");
      }
      $("end-inv").textContent = `Invigilator: "${r.invigilator}"`;
      $("end-teacher").textContent = `Teacher's remarks: ${r.teacher}`;
      cont.hidden = false;
      cont.focus();
    }, reduced() ? 0 : 1200);
  }

  $("end-continue").addEventListener("click", playCredits);
  $("end-again").addEventListener("click", () => hooks.onPlayAgain());
  $("end-title").addEventListener("click", () => hooks.onBackToTitle());
  $("end-h13").addEventListener("click", () => window.open(HOSTEL13_URL, "_blank", "noopener"));
  $("end-repo").addEventListener("click", () => window.open(REPO_URL, "_blank", "noopener"));
  root.addEventListener("keydown", (e: KeyboardEvent) => {
    if (!root.classList.contains("on")) return;
    e.stopPropagation();
    const fin = $("end-final");
    if (!fin.classList.contains("on")) return;
    const btns = Array.from(fin.querySelectorAll<HTMLButtonElement>("button"));
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowRight") btns[(i + 1) % btns.length].focus();
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") btns[(i - 1 + btns.length) % btns.length].focus();
    else return;
    e.preventDefault();
  });

  return {
    show,
    hide() {
      clear();
      isActive = false;
      root.classList.remove("on");
    },
    active: () => isActive,
  };
}
