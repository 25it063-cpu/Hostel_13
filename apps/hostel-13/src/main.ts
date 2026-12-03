// main.ts — Hostel 13 canvas app entry point.
// Loads the real hostel-13 level, creates the engine, wires keyboard →
// dispatch (the engine never touches the DOM — Req 6.1/6.4), and drives
// every app-side overlay: dialog box, inventory overlay and aria-live
// announcer (Requirements 3.1, 3.3, 4.2, 8.1–8.7).

import {
  loadLevel,
  createEngineWorld,
  mapKeyToAction,
  listInventory,
  type GameState,
} from "wraith-engine";
import hostelLevelJson from "./levels/hostel-13.json";
import { drawRoom, startTransition, isTransitionActive, setRenderPaused } from "./renderer.js";
import {
  type AppUi,
  createUi,
  openDialog,
  closeDialog,
  toggleInventory,
  openKeypad,
  openQuiz,
  updateKeypad,
  updateQuiz,
  closePuzzle,
  routeKey,
  openWin,
  formatElapsed,
} from "./ui.js";
import { handleKeypadKey } from "./keypad.js";
import { handleQuizKey, clampQuizIndex } from "./quiz.js";
import { handlePauseKey, PAUSE_OPTIONS } from "./pause.js";
import { initAudio } from "./audio.js";
import { createTitle } from "./title.js";
import { playIntroVideo } from "./introVideo.js";
import { fadeThrough, isFading } from "./fade.js";
import { createEnding } from "./ending.js";
import { DEVELOPER_URL, REPO_URL, ESCAPE_THE_EXAM_URL } from "./config.js";
import { saveGame, loadGame, hasSave, clearSave } from "./save.js";

// --- Canvas setup ---
const canvas = document.getElementById("game") as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error("Canvas element #game not found.");
}

const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("2D context unavailable.");
}

// The canvas is sized to the browser window (CSS 100vw/100vh) with the
// device pixel ratio baked into its backing store so it stays sharp on
// high-resolution screens; drawRoom handles tile scaling and centring.
function resizeCanvas(): void {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas!.width = Math.round(window.innerWidth * dpr);
  canvas!.height = Math.round(window.innerHeight * dpr);
  redraw();
}

// --- Engine bootstrap (real level, not the demo fixture) ---
const level = loadLevel(JSON.stringify(hostelLevelJson));
const engine = createEngineWorld(level);

// --- App UI state (overlays; never part of GameState) ---
let ui: AppUi = createUi();

// --- DOM refs ---
const dialogEl = document.getElementById("dialog")!;
const dialogSpeakerEl = document.getElementById("dialog-speaker")!;
const dialogTextEl = document.getElementById("dialog-text")!;
const inventoryEl = document.getElementById("inventory-overlay")!;
const inventoryListEl = document.getElementById("inventory-list")!;
const keypadEl = document.getElementById("keypad-overlay")!;
const keypadSpeakerEl = document.getElementById("keypad-speaker")!;
const keypadMessageEl = document.getElementById("keypad-message")!;
const keypadDisplayEl = document.getElementById("keypad-display")!;
const keypadFeedbackEl = document.getElementById("keypad-feedback")!;
const quizEl = document.getElementById("quiz-overlay")!;
const quizSpeakerEl = document.getElementById("quiz-speaker")!;
const quizMessageEl = document.getElementById("quiz-message")!;
const quizPromptEl = document.getElementById("quiz-prompt")!;
const quizOptionsEl = document.getElementById("quiz-options")!;
const quizFeedbackEl = document.getElementById("quiz-feedback")!;
const winEl = document.getElementById("win-overlay")!;
const winTextEl = document.getElementById("win-text")!;
const winStatsEl = document.getElementById("win-stats")!;
const announcerEl = document.getElementById("announcer")!;

// App clock: started on every game start/restart; never engine state, never saved.
let clockStart = Date.now();

function announce(text: string): void {
  // aria-live region announcing important events (Requirement 8.7).
  announcerEl.textContent = text;
}

/** Push the app UI state to the DOM: show/hide overlays, fill contents. */
function syncDom(): void {
  if (ui.overlay === "dialog" && ui.dialog) {
    dialogSpeakerEl.textContent = ui.dialog.speaker ?? "";
    dialogSpeakerEl.style.display = ui.dialog.speaker ? "block" : "none";
    dialogTextEl.textContent = ui.dialog.text;
    dialogEl.classList.remove("hidden");
  } else {
    dialogEl.classList.add("hidden");
  }

  if (ui.overlay === "inventory") {
    const entries = listInventory(level, engine.state as GameState);
    inventoryListEl.innerHTML = "";
    if (entries.length === 0) {
      const li = document.createElement("li");
      li.textContent = "Empty.";
      inventoryListEl.appendChild(li);
    } else {
      for (const entry of entries) {
        const li = document.createElement("li");
        const name = document.createElement("span");
        name.className = "item-name";
        name.textContent = entry.name;
        const desc = document.createElement("span");
        desc.className = "item-desc";
        desc.textContent = entry.description;
        li.appendChild(name);
        li.appendChild(desc);
        inventoryListEl.appendChild(li);
      }
    }
    inventoryEl.classList.remove("hidden");
    inventoryListEl.focus(); // keyboard-accessible (Requirement 8.2)
  } else {
    inventoryEl.classList.add("hidden");
  }

  if (ui.overlay === "keypad" && ui.keypad) {
    keypadSpeakerEl.textContent = ui.keypad.speaker ?? "";
    keypadSpeakerEl.style.display = ui.keypad.speaker ? "block" : "none";
    keypadMessageEl.textContent = ui.keypad.message ?? "";
    keypadDisplayEl.textContent =
      ui.keypad.buffer.digits + "_".repeat(
        Math.max(0, Math.min(4, 4 - ui.keypad.buffer.digits.length))
      );
    keypadFeedbackEl.textContent = ui.keypad.feedback ?? "";
    keypadEl.classList.remove("hidden");
    keypadEl.focus();
  } else {
    keypadEl.classList.add("hidden");
  }

  if (ui.overlay === "win" && ui.win) {
    winTextEl.textContent = ui.win.lines.join(" ");
    winStatsEl.textContent =
      `Moves: ${ui.win.moves} · Time: ${formatElapsed(ui.win.elapsedMs)}`;
    winEl.classList.remove("hidden");
  } else {
    winEl.classList.add("hidden");
  }

  if (ui.overlay === "quiz" && ui.quiz) {
    quizSpeakerEl.textContent = ui.quiz.speaker ?? "";
    quizSpeakerEl.style.display = ui.quiz.speaker ? "block" : "none";
    quizMessageEl.textContent = ui.quiz.message ?? "";
    quizPromptEl.textContent = ui.quiz.prompt;
    quizOptionsEl.innerHTML = "";
    ui.quiz.options.forEach((option, i) => {
      const li = document.createElement("li");
      li.textContent = `${i + 1}. ${option}`;
      if (i === ui.quiz!.selected) {
        li.classList.add("selected"); // visually identifiable (Req 8.5)
        li.setAttribute("aria-selected", "true");
      }
      quizOptionsEl.appendChild(li);
    });
    quizFeedbackEl.textContent = ui.quiz.feedback ?? "";
    quizEl.classList.remove("hidden");
    quizEl.focus();
  } else {
    quizEl.classList.add("hidden");
  }
}

function setUi(next: AppUi): void {
  ui = next;
  syncDom();
}

// Pause menu selection (app-side; null = closed). Never part of GameState.
let pauseSelected: number | null = null;

function redraw(): void {
  if (phase === "intro" || phase === "title") return; // nothing draws behind the intro video or title
  drawRoom(
    ctx!,
    engine.state as GameState,
    level,
    pauseSelected === null
      ? null
      : { options: PAUSE_OPTIONS, selected: pauseSelected },
    ui.overlay === "dialog" ? ui.dialog : null
  );
}

/** Which screen owns the keyboard: the title, the intro cutscene or the game. */
let phase: "title" | "intro" | "game" | "ending" = "title";

/** Restart path shared by the win screen and the pause menu. */
function restartGame(): void {
  clearSave();
  clockStart = Date.now();
  ui = createUi();
  pauseSelected = null;
  engine.restart();
  syncDom();
  redraw();
}

const ending = createEnding({
  playAgain: () => { phase = "game"; restartGame(); },
  backToTitle: () => goToTitle(false),
});

/**
 * Leave the game for the title screen. Stops the render loop and music, closes every
 * overlay and the pause menu, and resets the engine. The save is never cleared;
 * with `keepProgress` the current position is saved so RESUME continues from it.
 */
function goToTitle(keepProgress: boolean): void {
  if (keepProgress && phase === "game") saveGame(engine.save());
  phase = "title";
  setRenderPaused(true);
  audioCtl.halt();
  engine.restart();
  ui = createUi();
  pauseSelected = null;
  syncDom();
  title.show();
}

// --- Engine events  → UI + redraw -------------------------------------------

engine.on((ev) => {
  switch (ev.type) {
    case "dialog_text": {
      // Show interaction text in the dialog box and announce it
      // (Requirements 3.3, 8.1, 8.7).
      const content = {
        speaker: ev.speaker,
        text: ev.text,
        lineIndex: ev.lineIndex,
        lineCount: ev.lineCount,
      };
      ui = openDialog(ui, content);
      announce(
        (ev.speaker ? `${ev.speaker}: ` : "") + ev.text
      );
      break;
    }

    case "dialog_advanced": {
      // lineIndex === lineCount is the engine's "past the last line" close
      // signal; the dialog_text for the next line (when any) has already
      // refreshed the content above (Requirement 3.6 / 8.1).
      const count = ui.dialog?.lineCount;
      if (count !== undefined && ev.lineIndex >= count) {
        ui = closeDialog(ui);
      }
      break;
    }

    case "win_screen": {
      const elapsedMs = Date.now() - clockStart;
      clearSave();
      announce(`${ev.lines.join(" ")} Time: ${formatElapsed(elapsedMs)}.`);
      phase = "ending";
      void ending.start({
        winLines: ev.lines,
        elapsedMs,
        roomsCleared: level.rooms.length,
        roomsTotal: level.rooms.length,
      });
      break;
    }

    case "inventory_opened": {
      announce("Inventory opened.");
      break;
    }

    case "item_picked_up": {
      announce(`Picked up ${ev.name}.`);
      break;
    }

    case "item_consumed": {
      announce(`Used ${ev.itemId.replace(/_/g, " ")}.`);
      break;
    }

    case "lock_prompt": {
      // A locked code/question door: open the matching keyboard-driven
      // puzzle overlay (Requirements 8.3, 8.4, 8.7).
      if (ev.kind === "code") {
        ui = openKeypad(ui, ev.objectId, ev.message, ev.speaker);
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") +
            (ev.message ?? "A keypad blinks.") +
            " Enter the code using the number keys, then press Enter."
        );
      } else {
        ui = openQuiz(
          ui,
          ev.objectId,
          ev.prompt ?? "",
          ev.options ?? ["", "", "", ""],
          ev.message,
          ev.speaker
        );
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") +
            (ev.message ? ev.message + " " : "") +
            (ev.prompt ?? "") +
            " Four options. Use arrows or 1 to 4, then Enter."
        );
      }
      break;
    }

    case "lock_result": {
      if (ev.unlocked) {
        saveGame(engine.save());
        announce("Unlocked.");
        ui = closeDialog(ui);
      } else if (ui.overlay === "keypad" && ui.keypad) {
        // Wrong code: feedback inside the keypad; retry unlimited (Req 5.4).
        const message = ev.message + (ev.hint ? ` Hint: ${ev.hint}` : "");
        ui = updateKeypad(ui, (content) => ({ ...content, feedback: message }));
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") + message
        );
      } else if (ui.overlay === "quiz" && ui.quiz) {
        // Wrong answer: feedback + hint inside the quiz; retry unlimited.
        const message = ev.message + (ev.hint ? ` Hint: ${ev.hint}` : "");
        ui = updateQuiz(ui, (content) => ({ ...content, feedback: message }));
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") + message
        );
      } else {
        // Locked feedback outside a puzzle overlay: dialog box (with
        // optional speaker) + announcement.
        ui = openDialog(ui, {
          speaker: ev.speaker,
          text: ev.message,
        });
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") +
            ev.message + (ev.hint ? ` Hint: ${ev.hint}` : "")
        );
      }
      break;
    }

    case "room_changed": {
      startTransition(ev.roomId);
      saveGame(engine.save());
      break;
    }

    case "door_unlocked": {
      announce("The door unlocks.");
      break;
    }

    case "alcove_opened": {
      announce("The alcove opens.");
      break;
    }

    default:
      break;
  }

  syncDom();
  redraw();
});


// --- Keyboard handler (app owns DOM, engine never touches it) -------------

window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (phase !== "game" || isFading()) return;
  if (pauseSelected !== null) {
    // Pause menu open: it owns the keyboard; movement/interact are ignored.
    e.preventDefault();
    const result = handlePauseKey(pauseSelected, e.key);
    if (result.kind === "moved") {
      pauseSelected = result.selected;
      announce(PAUSE_OPTIONS[pauseSelected]);
      redraw();
    } else if (result.kind === "resume" || (result.kind === "choose" && result.option === "Resume")) {
      pauseSelected = null;
      announce("Game resumed.");
      redraw();
    } else if (result.kind === "choose" && result.option === "Back to Title") {
      void fadeThrough(() => goToTitle(true));
    } else if (result.kind === "choose") {
      restartGame();
      // Keep any intro dialog announcement the restart produced.
      announce(`Game restarted. ${announcerEl.textContent ?? ""}`.trim());
    }
    return;
  }

  if (e.key === "Escape" && ui.overlay === null) {
    e.preventDefault();
    pauseSelected = 0;
    announce(`Paused. ${PAUSE_OPTIONS[0]} selected. Use up and down, Enter to choose, Escape to resume.`);
    redraw();
    return;
  }

  const route = routeKey(e.key, ui);

  if (route === "ignore") {
    // Movement (and overlay-specific swallow) while an overlay is open.
    e.preventDefault();
    return;
  }

  if (route === "engine") {
    const action = mapKeyToAction(e.key);
    if (action) {
      e.preventDefault();
      if (action.type === "move" && isTransitionActive()) return;
      engine.dispatch(action);
      if (action.type === "open_inventory") {
        setUi(toggleInventory(ui));
      }
    }
    return;
  }

  // route === "consume": the overlay handles the key app-side.
  e.preventDefault();
  const key = e.key;
  if (ui.overlay === "win") {
    // Enter restarts: reset the app clock, close the screen, restart engine.
    if (key === "Escape") { void fadeThrough(() => goToTitle(false)); return; }
    restartGame();
    return;
  }
  if (key === "i" || key === "I") {
    engine.dispatch({ type: "open_inventory" });
    setUi(toggleInventory(ui));
    return;
  }

  if (ui.overlay === "keypad" && ui.keypad) {
    // Numeric keypad: digits append, Backspace erases, Enter submits the
    // buffered code to the engine (Requirement 8.3); Escape leaves.
    const objectId = ui.keypad.objectId;
    const result = handleKeypadKey(ui.keypad.buffer, key);
    ui = updateKeypad(ui, (content) => ({
      ...content,
      buffer: result.buffer,
      feedback:
        result.kind === "updated" || result.kind === "submit"
          ? ""
          : content.feedback,
    }));
    if (result.kind === "submit" && result.code.length > 0) {
      engine.dispatch({ type: "submit_code", objectId, code: result.code });
      announce(`Code ${result.code} entered.`);
    } else if (result.kind === "cancel") {
      ui = closePuzzle(ui);
    }
    setUi(ui);
    return;
  }

  if (ui.overlay === "quiz" && ui.quiz) {
    // Quiz: arrows/1–4 select (clamped to 0..3), Enter submits the answer
    // index to the engine (Requirement 8.4); Escape leaves.
    const objectId = ui.quiz.objectId;
    const result = handleQuizKey(ui.quiz.selected, key);
    if (result.kind === "moved") {
      ui = updateQuiz(ui, (content) => ({
        ...content,
        selected: result.selected,
        feedback: "",
      }));
      announce(`Option ${result.selected + 1}: ${ui.quiz!.options[result.selected]}`);
    } else if (result.kind === "submit") {
      const selected = clampQuizIndex(ui.quiz.selected);
      const chosenText = ui.quiz.options[selected];
      engine.dispatch({
        type: "submit_answer",
        objectId,
        index: selected,
        });
        announce(`Answer ${selected + 1}: ${chosenText}`);
    } else if (result.kind === "cancel") {
      ui = closePuzzle(ui);
    }
    setUi(ui);
    return;
  }

  if (ui.overlay === "inventory") {
    setUi(toggleInventory(ui)); // Enter / E / Esc closes the overlay
    return;
  }
  if (ui.overlay === "dialog") {
    // Escape or single-line confirm closes the box; multi-line advance
    // never reaches here (it routes "engine").
    setUi(closeDialog(ui));
  }
});

const audioCtl = initAudio(announce);
// --- Initial draw + resize ---
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

// --- Title screen, intro cutscene and fades ---
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const introEl = document.getElementById("intro")!;
const introVideoEl = document.getElementById("intro-video") as HTMLVideoElement;
const introCardEl = document.getElementById("intro-card")!;

function hideIntro(): void {
  introEl.classList.add("hidden");
  introCardEl.classList.add("hidden");
  introVideoEl.removeAttribute("src");
  introVideoEl.load();
}

const title = createTitle({
  hasSave,
  onPlay: () => void startNewGame(),
  onResume: () => void resumeGame(),
  onCredits: () => void ending.playCredits(() => title.show()),
  onDeveloper: () => { window.open(DEVELOPER_URL, "_blank", "noopener,noreferrer"); },
  onRepo: () => { window.open(REPO_URL, "_blank", "noopener,noreferrer"); },
  // The link is added later: do nothing until config.ts has a real URL.
  onEscapeTheExam: () => { if (ESCAPE_THE_EXAM_URL.startsWith("http")) window.open(ESCAPE_THE_EXAM_URL, "_blank", "noopener,noreferrer"); },
  isMuted: () => audioCtl.isMuted(),
  toggleMute: () => audioCtl.toggleMute(),
});

async function startNewGame(): Promise<void> {
  if (phase !== "title" || isFading()) return;
  phase = "intro";
  setRenderPaused(true);
  clearSave();
  let playing: ReturnType<typeof playIntroVideo> | null = null;
  await fadeThrough(() => {
    title.hide();
    playing = playIntroVideo(level.introLines ?? [], audioCtl.duck);
  });
  const result = await playing!;
  await fadeThrough(() => {
    hideIntro();
    phase = "game";
    setRenderPaused(false);
    audioCtl.allow();
    // "failed" or "skipped": the engine's own intro dialog carries the story.
    restartGame();
  });
}

async function resumeGame(): Promise<void> {
  const saved = loadGame();
  if (!saved || phase !== "title" || isFading()) return;
  await fadeThrough(() => {
    try {
      engine.restore(saved);
    } catch {
      clearSave();
      title.show();
      return;
    }
    title.hide();
    audioCtl.allow();
    setRenderPaused(false);
    clockStart = Date.now();
    ui = createUi();
    pauseSelected = null;
    phase = "game";
    syncDom();
    redraw();
  });
}

void fadeThrough(() => title.show());