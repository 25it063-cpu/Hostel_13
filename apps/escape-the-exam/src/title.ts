// title.ts — title screen, credits, settings and new-game confirm, plus the fade between them.
// Pure DOM + canvas; knows nothing about the engine. main.ts supplies the hooks.
import { CREDITS_LINES, creditsOffset } from "./credits.js";
import { drawTitleScene, renderLogo } from "./titleScene.js";
import { setDesiredTrack } from "./audio.js";
import { getSettings, updateSettings } from "./settings.js";
import { parseQuestionBank, SAMPLE_CSV, MIN_QUESTIONS, MAX_QUESTIONS, usedCount, type BankQuestion } from "./questionBank.js";

export interface TitleHooks {
  hasSave(): boolean;
  onPlay(): void; // start a new game (save already confirmed for deletion)
  onResume(): void;
  /** Swap in a level built from these questions (no reload). Returns false if it could not be built. */
  onUseBank(questions: BankQuestion[]): boolean;
  /** Switch back to the built-in DBMS level (no reload). */
  onUseDemo(): void;
}

export interface TitleController {
  /** Fade to the title screen; `during` runs while the screen is black. */
  showTitle(during?: () => void): void;
  /** Start a new game as if PLAY was pressed (used after a bank reload). */
  play(): void;
  /** Fade in the settings panel over whatever is showing (the pause menu). */
  openSettings(): void;
  /** True while any title-flow screen, the settings panel or a fade is up: the game ignores input. */
  blocksGame(): boolean;
}

type Screen = "title" | "credits" | "settings" | "dev" | "confirm" | "bank" | "none";

const $ = (id: string): HTMLElement => document.getElementById(id)!;

export function createTitle(hooks: TitleHooks): TitleController {
  const root = $("title-root");
  const canvas = $("title-canvas") as HTMLCanvasElement;
  const fadeEl = $("fade");
  const menu = $("title-menu");
  const note = $("title-note");
  const creditsEl = $("credits");
  const creditsRoll = $("credits-roll");
  const settingsEl = $("settings");
  const confirmEl = $("confirm");
  const devEl = $("dev");
  const bankEl = $("bank");
  const bankDrop = $("bank-drop");
  const bankFile = $("bank-file") as HTMLInputElement;
  const bankStatus = $("bank-status");
  const bankErrors = $("bank-errors");
  const bankPreview = $("bank-preview");
  const bankPlay = $("bank-play") as HTMLButtonElement;
  let bankQuestions: BankQuestion[] = [];
  const music = $("set-music") as HTMLInputElement;
  const sound = $("set-sound") as HTMLInputElement;
  const mute = $("set-mute") as HTMLInputElement;
  const resumeBtn = $("btn-resume") as HTMLButtonElement;

  const reduced = (): boolean =>
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FADE_MS = (): number => (reduced() ? 0 : 350);

  let screen: Screen = "none";
  let overGame = false; // settings opened from the pause menu
  let busy = false;
  let creditsStart = 0;
  let raf = 0;

  // Credits text
  for (const line of CREDITS_LINES) {
    const p = document.createElement("p");
    p.textContent = line.text;
    if (line.kind) p.className = `c-${line.kind}`;
    if (line.kind === "gap") p.innerHTML = "&nbsp;";
    creditsRoll.appendChild(p);
  }

  function enabledButtons(container: HTMLElement): HTMLButtonElement[] {
    return Array.from(container.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  }
  function focusButton(container: HTMLElement, i: number): void {
    const list = enabledButtons(container);
    if (list.length) list[(i + list.length) % list.length].focus();
  }
  function showOnly(next: Screen): void {
    screen = next;
    menu.classList.toggle("hidden", next !== "title");
    note.classList.toggle("hidden", next !== "title");
    creditsEl.classList.toggle("hidden", next !== "credits");
    settingsEl.classList.toggle("hidden", next !== "settings");
    confirmEl.classList.toggle("hidden", next !== "confirm");
    devEl.classList.toggle("hidden", next !== "dev");
    bankEl.classList.toggle("hidden", next !== "bank");
    root.classList.toggle("hidden", next === "none");
    root.classList.toggle("over-game", overGame);
    if (next !== "none" && !overGame) setDesiredTrack("menu"); // title, loader, credits, settings, dev, confirm
    if (next === "title") {
      resumeBtn.disabled = !hooks.hasSave();
      note.textContent = "";
      focusButton(menu, resumeBtn.disabled ? 0 : 1);
    } else if (next === "credits") {
      creditsStart = performance.now();
      $("credits-back").focus();
    } else if (next === "settings") {
      const s = getSettings();
      music.value = String(Math.round(s.music * 100));
      sound.value = String(Math.round(s.sound * 100));
      mute.checked = s.muted;
      music.focus();
    } else if (next === "dev") {
      $("dev-linkedin").focus();
    } else if (next === "bank") {
      $("bank-pick").focus();
    } else if (next === "confirm") {
      focusButton(confirmEl, 1); // default to Cancel
    }
    if (next !== "none" && !overGame) startLoop();
  }

  /** Fade to black, swap screens while black, fade back in. */
  function fade(swap: () => void): void {
    if (busy) return;
    busy = true;
    const ms = FADE_MS();
    fadeEl.style.transitionDuration = `${ms}ms`;
    fadeEl.classList.add("on");
    window.setTimeout(() => {
      swap();
      fadeEl.classList.remove("on");
      window.setTimeout(() => (busy = false), ms);
    }, ms);
  }

  // --- animated scene loop (title and credits backdrop) ---
  function startLoop(): void {
    if (raf) return;
    const tick = (now: number): void => {
      raf = 0;
      if (screen === "none" || overGame) return;
      draw(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function draw(now: number): void {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      renderLogo(w, h);
    }
    const g = canvas.getContext("2d");
    if (g) drawTitleScene(g, w, h, now / 1000, reduced(), screen === "title");
    if (screen === "credits") {
      const y = creditsOffset(now - creditsStart, creditsEl.clientHeight, creditsRoll.offsetHeight);
      creditsRoll.style.transform = `translateY(${y}px)`;
    }
  }

  // --- question bank screen ---
  function downloadSample(): void {
    const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-questions.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  function showBank(text: string): void {
    const { questions, errors } = parseQuestionBank(text);
    const ok = questions.length >= MIN_QUESTIONS;
    bankQuestions = ok ? questions : [];
    bankPlay.disabled = !ok;
    bankErrors.replaceChildren(
      ...errors.map((e) => Object.assign(document.createElement("li"), { textContent: e }))
    );
    bankPreview.replaceChildren(
      ...(ok ? questions.slice(0, 8) : []).map((q) =>
        Object.assign(document.createElement("li"), {
          textContent: `${q.question} (answer: ${q.options[q.correct]})`,
        })
      )
    );
    if (ok && questions.length > 8) {
      bankPreview.appendChild(Object.assign(document.createElement("li"), { textContent: `...and ${questions.length - 8} more`, style: "list-style:none" }));
    }
    bankStatus.textContent = ok
      ? (questions.length > MAX_QUESTIONS
          ? `${questions.length} questions loaded, only the first ${MAX_QUESTIONS} will be used (maximum is ${MAX_QUESTIONS})`
          : `${questions.length} questions loaded, all ${usedCount(questions.length)} will be used`) + (errors.length ? ` (${errors.length} row problem${errors.length > 1 ? "s" : ""} skipped)` : "")
      : "No question bank loaded.";
  }
  function readBankFile(file: File | undefined): void {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      bankQuestions = [];
      bankPlay.disabled = true;
      bankPreview.replaceChildren();
      bankStatus.textContent = "No question bank loaded.";
      bankErrors.replaceChildren(Object.assign(document.createElement("li"), { textContent: "Please choose a .csv file." }));
      return;
    }
    file.text().then(showBank, () => {
      bankStatus.textContent = "Could not read that file.";
    });
  }
  bankFile.addEventListener("change", () => {
    readBankFile(bankFile.files?.[0]);
    bankFile.value = "";
  });
  for (const ev of ["dragenter", "dragover"]) {
    bankDrop.addEventListener(ev, (e) => {
      e.preventDefault();
      bankDrop.classList.add("over");
    });
  }
  for (const ev of ["dragleave", "drop"]) {
    bankDrop.addEventListener(ev, () => bankDrop.classList.remove("over"));
  }
  bankDrop.addEventListener("drop", (e) => {
    e.preventDefault();
    readBankFile((e as DragEvent).dataTransfer?.files?.[0]);
  });
  // --- actions ---
  function startNewGame(): void {
    fade(() => {
      hooks.onPlay();
      overGame = false;
      showOnly("none");
    });
  }
  function closeSettings(): void {
    if (busy) return;
    if (overGame) {
      fade(() => {
        overGame = false;
        showOnly("none");
      });
    } else {
      fade(() => showOnly("title"));
    }
  }
  function openLink(url: string): void {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  const actions: Record<string, () => void> = {
    "btn-play": () => (hooks.hasSave() ? fade(() => showOnly("confirm")) : startNewGame()),
    "btn-resume": () =>
      fade(() => {
        hooks.onResume();
        showOnly("none");
      }),
    "btn-bank": () => fade(() => showOnly("bank")),
    "bank-back": () => fade(() => showOnly("title")),
    "bank-pick": () => bankFile.click(),
    "bank-sample": downloadSample,
    "bank-play": () => {
      // Runs inside the START ESCAPE click, so the music can start from this user gesture.
      if (bankQuestions.length >= MIN_QUESTIONS && hooks.onUseBank(bankQuestions)) startNewGame();
    },
    "bank-demo": () => {
      hooks.onUseDemo();
      actions["btn-play"](); // starts from this click (asks first if a saved game exists)
    },
    "btn-credits": () => fade(() => showOnly("credits")),
    "btn-settings": () => fade(() => showOnly("settings")),
    "btn-dev": () => fade(() => showOnly("dev")),
    "dev-back": () => fade(() => showOnly("title")),
    "dev-linkedin": () => openLink("https://www.linkedin.com/in/mirdhula-sree-d"),
    "dev-star": () => openLink("https://github.com/25it063-cpu/wraith-engine-games"),
    "dev-games": () => openLink("https://hostel-13.vercel.app"),
    "credits-back": () => fade(() => showOnly("title")),
    "settings-back": closeSettings,
    "confirm-yes": startNewGame,
    "confirm-no": () => fade(() => showOnly("title")),
  };
  for (const [id, fn] of Object.entries(actions)) {
    const el = $(id) as HTMLButtonElement;
    el.addEventListener("click", () => {
      if (!busy && !el.disabled) fn();
    });
  }
  // Hover moves the keyboard selection too.
  menu.querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
    b.addEventListener("pointerenter", () => {
      if (!b.disabled && !busy) b.focus();
    })
  );

  music.addEventListener("input", () => updateSettings({ music: Number(music.value) / 100 }));
  sound.addEventListener("input", () => updateSettings({ sound: Number(sound.value) / 100 }));
  mute.addEventListener("change", () => updateSettings({ muted: mute.checked }));

  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (screen === "none") return;
      if (busy) {
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (screen === "credits") actions["credits-back"]();
        else if (screen === "settings") closeSettings();
        else if (screen === "confirm") actions["confirm-no"]();
        else if (screen === "bank") actions["bank-back"]();
        else if (screen === "dev") actions["dev-back"]();
        return;
      }
      if (screen === "settings" || screen === "bank") return; // native Tab / arrows / Space on sliders and checkbox
      const container = screen === "title" ? menu : screen === "confirm" ? confirmEl : screen === "dev" ? devEl : null;
      if (!container) return;
      const list = enabledButtons(container);
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      if (["ArrowDown", "s", "S", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        focusButton(container, i + 1);
      } else if (["ArrowUp", "w", "W", "ArrowLeft"].includes(e.key)) {
        e.preventDefault();
        focusButton(container, i - 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (i >= 0) list[i].click();
      }
    }
  );

  window.addEventListener("resize", () => {
    if (screen !== "none") canvas.width = 0; // forces a logo rebuild on the next frame
  });

  // Start on the title screen.
  showOnly("title");

  return {
    play: () => actions["btn-play"](),
    showTitle(during) {
      fade(() => {
        during?.();
        overGame = false;
        showOnly("title");
      });
    },
    openSettings() {
      if (busy) return;
      fade(() => {
        overGame = true;
        showOnly("settings");
      });
    },
    blocksGame: () => busy || screen !== "none",
  };
}
