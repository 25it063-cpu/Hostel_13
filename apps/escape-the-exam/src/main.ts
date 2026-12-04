// main.ts — Escape the Exam canvas app entry point.
// Loads the real escape-the-exam level, creates the engine, wires keyboard →
// dispatch (the engine never touches the DOM — Req 6.1/6.4), and drives
// every app-side overlay: dialog box, inventory overlay and aria-live
// announcer (Requirements 3.1, 3.3, 4.2, 8.1–8.7).

import {
  loadLevel,
  createEngineWorld,
  mapKeyToAction,
  listInventory,
  type Direction,
  type GameState,
  type LevelObject,
  type SerializedState,
} from "wraith-engine";
import levelJson from "./levels/escape-the-exam.json";
import {
  drawRoom,
  isTransitionActive,
  beginDoorExit,
  doorExitElapsed,
  endDoorExit,
  beginArrival,
  skipTitleCard,
  titleCardVisible,
  lockShakeFx,
  unlockFx,
  type WorldView,
} from "./renderer.js";
import { drawItemIcon } from "./art.js";
import {
  type Body,
  type Facing8,
  type Input,
  CARDINAL_DELTA,
  INTERACT_RANGE,
  TILE,
  buildSolidGrid,
  cardinalFromVector,
  facingFromVector,
  inputVector,
  moveAndCollide,
  nearestInteractable,
  tileAt,
  tileCenter,
  updateVelocity,
  walkableDoorAt,
} from "./physics.js";
import {
  type Camera,
  screenShake,
  stepShake,
  updateCamera,
  viewSize,
} from "./camera.js";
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
import { handleQuizKey, clampQuizIndex, type QuizIndex } from "./quiz.js";
import {
  ANSWER_SECONDS,
  RETRY_MARKS,
  START_MARKS,
  applyPenalty,
  letterToIndex,
  timeLeftFraction,
  wrongIndexFor,
} from "./exam.js";
import { handlePauseKey, PAUSE_OPTIONS } from "./pause.js";
import { initAudio, setDesiredTrack } from "./audio.js";
import {
  blip,
  correctSting,
  doorCreak,
  lockClick,
  roomSting,
  footstep,
  footstepKind,
  alertPing,
  ghostWhisper,
  paperRustle,
  setRoomTone,
  unlockSfx,
  wrongSting,
} from "./sfx.js";
import { type Puff, spawnPuff, stepPuffs } from "./fx.js";
import { EXIT_MS, WALK_IN_MS, titleFor } from "./moments.js";
import { lightLevel, lightsForRoom } from "./lighting.js";
import {
  DESKS,
  MONITOR_WAYPOINTS,
  type Monitor,
  type TilePos,
  createMonitor,
  CATCH_DIST,
  INVULN_SECONDS,
  marksAfterCatch,
  nearestDesk,
  resetMonitor,
  roastFor,
  updateMonitor,
  visionCone,
  visionRange,
  withBlocked,
} from "./stealth.js";
import { shouldBlip, visibleChars } from "./typewriter.js";
import { clearSave, readSave, writeSave } from "./save.js";
import { createEnding } from "./ending.js";
import { buildReport } from "./report.js";
import { createTitle } from "./title.js";
import { buildLevel, type QuizItem } from "./questionBank.js";
import { createIntro, isContinueKey, isSkipKey } from "./intro.js";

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
// A question bank chosen on the title screen replaces the level in place (no page reload, so the
// click that starts the game stays a user gesture for audio).
let usingCustom = false;
/** Door id -> all its questions (custom banks only). The engine holds just the first one per door. */
let batches: Record<string, QuizItem[]> | null = null;/** The quiz sequence in progress at a door (null for single-question doors and the demo level). */
let run: { objectId: string; index: number } | null = null;
let level = loadLevel(JSON.stringify(levelJson));
let engine = createEngineWorld(level);
/** Swap the level and engine (question bank or demo). The shared audio manager is untouched. */
function useLevel(next: ReturnType<typeof loadLevel>, nextBatches: Record<string, QuizItem[]> | null): void {
  level = next;
  batches = nextBatches;
  usingCustom = nextBatches !== null;
  run = null;
  roomIds = level.rooms.map((r) => r.id);
  engine = createEngineWorld(level);
  engine.on(onEngineEvent);
  engine.start();
}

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
const quizProgressEl = document.getElementById("quiz-progress")!;
const quizPromptEl = document.getElementById("quiz-prompt")!;
const quizOptionsEl = document.getElementById("quiz-options")!;
const quizFeedbackEl = document.getElementById("quiz-feedback")!;
const winEl = document.getElementById("win-overlay")!;
const winTextEl = document.getElementById("win-text")!;
const winStatsEl = document.getElementById("win-stats")!;
const announcerEl = document.getElementById("announcer")!;
const marksHudEl = document.getElementById("marks-hud")!;
const failedEl = document.getElementById("failed-overlay")!;
const retryBtn = document.getElementById("failed-retry")!;
const timerFgEl = document.getElementById("timer-fg")!;
const timerRingEl = document.getElementById("timer-ring")!;
const timerTextEl = document.getElementById("timer-text")!;
const stampEl = document.getElementById("stamp")!;

// App clock: started on every game start/restart; never engine state, never saved.
let clockStart = Date.now();

function announce(text: string): void {
  // aria-live region announcing important events (Requirement 8.7).
  announcerEl.textContent = text;
}

/** Push the app UI state to the DOM: show/hide overlays, fill contents. */
function syncDom(): void {
  if (ui.overlay !== "quiz") run = null;
  if (ui.overlay === "dialog" && ui.dialog) {
    dialogSpeakerEl.textContent = ui.dialog.speaker ?? "";
    dialogSpeakerEl.style.display = ui.dialog.speaker ? "block" : "none";
    syncTyper(ui.dialog);
    dialogEl.classList.remove("hidden");
  } else {
    typer.key = "";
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
        const icon = document.createElement("canvas");
        icon.width = 72;
        icon.height = 72;
        icon.style.cssText = "width:36px;height:36px;flex:none;margin-right:10px;vertical-align:middle";
        icon.setAttribute("aria-hidden", "true");
        const ig = icon.getContext("2d");
        if (ig) drawItemIcon(ig, entry.itemId, 36, 36, 60, 0, false);
        li.appendChild(icon);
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
    winTextEl.textContent = `Invigilator: ${ui.win.lines.join(" ")}`;
    winStatsEl.textContent =
      "";
    winEl.classList.remove("hidden");
  } else {
    winEl.classList.add("hidden");
  }

  if (ui.overlay === "quiz" && ui.quiz) {
    quizSpeakerEl.textContent = ui.quiz.speaker ?? "";
    quizSpeakerEl.style.display = ui.quiz.speaker ? "block" : "none";
    const total = run ? batches?.[run.objectId]?.length ?? 0 : 0;
    quizProgressEl.textContent = run && total > 1 ? `Question ${run.index + 1} of ${total}` : "";
    quizMessageEl.textContent = ui.quiz.message ?? "";
    quizPromptEl.textContent = ui.quiz.prompt;
    quizOptionsEl.innerHTML = "";
    ui.quiz.options.forEach((option, i) => {
      const li = document.createElement("li");
      li.textContent = `${String.fromCharCode(65 + i)}. ${option}`;
      li.addEventListener("click", () => chooseOption(i as QuizIndex));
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

// --- Free-movement world (app side; the engine only ever sees tile positions) ---
const body: Body = { x: 0, y: 0, vx: 0, vy: 0 };
const camera: Camera = { x: 0, y: 0 };
let facing: Facing8 = "s";
let walkPhase = 0;
let currentRoomId = "";
let lastTile = { col: -1, row: -1 };
let targetId: string | null = null; // highlighted object
let activeTargetId: string | null = null; // object of the conversation in progress
let shake = { x: 0, y: 0 };
const heldKeys = new Set<string>();
let flashlightOn = true;
let lightAngle = Math.PI / 2; // smoothed beam direction
const puffs: Puff[] = [];
let stepIndex = 0;
let hudText = ""; // latest objective from the engine
let pendingDoor: { col: number; row: number } | null = null; // door tile being walked through
let walkIn: { from: { x: number; y: number }; to: { x: number; y: number }; start: number } | null = null;

// Typewriter state for the dialog box.
let typer = { key: "", full: "", start: 0, shown: 0 };
function typedKey(d: { speaker?: string; text: string; lineIndex?: number }): string {
  return `${d.speaker ?? ""}|${d.lineIndex ?? -1}|${d.text}`;
}
/** Show the dialog text, restarting the typewriter when the line changes. */
function syncTyper(d: { speaker?: string; text: string; lineIndex?: number }): void {
  const key = typedKey(d);
  if (key !== typer.key) {
    typer = {
      key,
      full: d.text,
      start: performance.now(),
      shown: prefersReducedMotion() ? d.text.length : 0,
    };
  }
  dialogTextEl.textContent = typer.full.slice(0, typer.shown);
}
function updateTyper(now: number): void {
  if (ui.overlay !== "dialog" || typer.shown >= typer.full.length) return;
  const next = visibleChars(now - typer.start, typer.full.length);
  if (next === typer.shown) return;
  if (shouldBlip(typer.full, typer.shown, next)) blip(ui.dialog?.speaker ? 0.8 : 1);
  typer.shown = next;
  dialogTextEl.textContent = typer.full.slice(0, next);
}
/** Finish the current line instantly; returns true if it was still typing. */
function completeTyping(): boolean {
  if (ui.overlay !== "dialog" || typer.shown >= typer.full.length) return false;
  typer.shown = typer.full.length;
  dialogTextEl.textContent = typer.full;
  return true;
}

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type MutablePlayer = { position: { col: number; row: number }; facing: Direction };
/** The engine exposes state read-only; the app sets position/facing so the engine's
 *  tile-based interaction and door logic can run unchanged. */
const enginePlayer = (): MutablePlayer =>
  (engine.state as GameState).player as unknown as MutablePlayer;

function currentRoom() {
  return level.rooms.find((r) => r.id === (engine.state as GameState).currentRoomId)!;
}

function viewport(): { w: number; h: number } {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  return { w: canvas!.width / dpr, h: canvas!.height / dpr };
}

/** Put the player on the centre of the engine's tile (spawn, room change, restart). */
function placeAtEngineTile(): void {
  const st = engine.state as GameState;
  const p = st.player.position;
  const c = tileCenter(p.col, p.row);
  body.x = c.x;
  body.y = c.y;
  body.vx = body.vy = 0;
  lastTile = { col: p.col, row: p.row };
  currentRoomId = st.currentRoomId;
  setRoomTone(currentRoomId);
  puffs.length = 0;
  walkIn = null;
  pendingDoor = null;
  endDoorExit();
  activeTargetId = null;
  hiddenDesk = null;
  monitor = createMonitor(currentRoomId, p);
  monitorCone = [];
  snapCamera();
}

function snapCamera(): void {
  const room = currentRoom();
  const v = viewport();
  const vs = viewSize(v.w, v.h);
  updateCamera(
    camera, body, vs, { w: room.width * TILE_PX, h: room.height * TILE_PX }, 0, true
  );
}
const TILE_PX = 96;

// --- Exam marks, answer timer and failed screen ---
let marks = START_MARKS;
let failed = false;
let paper: { deadline: number; stamp: "correct" | "wrong" | null; until: number } = {
  deadline: 0,
  stamp: null,
  until: 0,
};
// Run stats for the report card (reset on every start/restart).
const askedIds = new Set<string>();
const correctIds = new Set<string>();
let wrongCount = 0;
let hintCount = 0;
function resetRunStats(): void {
  askedIds.clear();
  correctIds.clear();
  wrongCount = 0;
  hintCount = 0;
}
let roomSnapshot: SerializedState | null = null; // engine state at room entry (retry target)
const STAMP_MS = 1300;
const RING_LENGTH = 163.36; // 2π × r(26)

function setMarks(m: number): void {
  marks = m;
  marksHudEl.textContent = `MARKS ${marks}`;
  marksHudEl.classList.toggle("low", marks <= 30);
}

// --- Title flow and save/resume ---
let mode: "title" | "intro" | "playing" | "ending" = "title";
/** Change the scene and tell the shared music manager which track that scene wants. */
function setMode(m: typeof mode): void {
  mode = m;
  document.body.classList.toggle("in-intro", m === "intro");
  setDesiredTrack(m === "playing" ? "ingame" : m === "intro" ? "intro" : "menu");
}
setDesiredTrack("menu");
const store = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
let roomIds = level.rooms.map((r) => r.id);

/** Save the engine state (room, flags, unlocked doors, inventory) plus marks. */
function saveGame(): void {
  if (usingCustom || mode !== "playing" || failed || marks <= 0) return;
  writeSave(store(), { state: engine.save(), marks });
}

// Opening cutscene: plays once after PLAY on a new game, then the game fades in.
const FADE_IN_MS = 700;
let introStartedAt = 0;
let gameFadeStart = -Infinity;
const intro = createIntro(
  level.introLines ?? [],
  {
    onDone: () => {
      restartGame();
      setMode("playing");
      gameFadeStart = performance.now();
      announce("Escape the Exam. Find the gate key.");
    },
    onTitleCard: () => {
      setDesiredTrack("ingame"); // the title card already plays the in-game music
      announce("Escape the Exam. Find the gate key. Pass every paper to get out. Press Enter to continue.");
    },
  },
  prefersReducedMotion
);
function startNewGame(): void {
  if (!usingCustom) clearSave(store());
  setMode("intro");
  introStartedAt = performance.now();
  intro.start(introStartedAt);
  announce("Intro cutscene. Press Space or Escape to skip.");
}

function resumeGame(): void {
  const data = usingCustom ? null : readSave(store(), roomIds);
  if (!data) {
    startNewGame();
    return;
  }
  try {
    engine.restore(data.state);
  } catch {
    clearSave(store());
    startNewGame();
    return;
  }
  clockStart = Date.now();
  ui = createUi();
  pauseSelected = null;
  catches = 0;
  resetRunStats();
  failed = false;
  failedEl.classList.add("hidden");
  paper.stamp = null;
  stampEl.className = "";
  stampEl.textContent = "";
  setMarks(data.marks);
  roomSnapshot = engine.save();
  placeAtEngineTile();
  beginArrival(titleFor(currentRoomId), hudText, true);
  syncDom();
  redraw();
  setMode("playing");
}

const title = createTitle({
  hasSave: () => !usingCustom && readSave(store(), roomIds) !== null,
  onPlay: startNewGame,
  onResume: resumeGame,
  onUseBank: (questions) => {
    try {
      const built = buildLevel(levelJson, questions);
      useLevel(loadLevel(JSON.stringify(built.level)), built.batches);
      return true;
    } catch {
      return false;
    }
  },
  onUseDemo: () => {
    if (usingCustom) useLevel(loadLevel(JSON.stringify(levelJson)), null);
  },
});function quitToTitle(): void {
  quitToTitleFrom();
}
function quitToTitleFrom(during?: () => void): void {
  title.showTitle(() => {
    during?.();
    setMode("title");
    pauseSelected = null;
    heldKeys.clear();
    ui = createUi();
    syncDom();
  });
}

function startPaperTimer(now = performance.now()): void {
  paper = { deadline: now + ANSWER_SECONDS * 1000, stamp: null, until: 0 };
  stampEl.className = "";
  stampEl.textContent = "";
}

function showStamp(kind: "correct" | "wrong"): void {
  paper.stamp = kind;
  paper.until = performance.now() + STAMP_MS;
  stampEl.className = kind;
  stampEl.textContent = kind === "correct" ? "A+" : "X";
}

function questionLock(objectId: string): { correctIndex: number; wrongMessage?: string; wrongSpeaker?: string } | null {
  for (const r of level.rooms) {
    const o = r.objects.find((x) => x.id === objectId) as
      | { lock?: { type: string; correctIndex?: number; wrongMessage?: string; wrongSpeaker?: string } }
      | undefined;
    if (o?.lock?.type === "question")
      return { correctIndex: o.lock.correctIndex ?? 0, wrongMessage: o.lock.wrongMessage, wrongSpeaker: o.lock.wrongSpeaker };
  }
  return null;
}

/** Answer with option `i` (A-D key, digit, click). The engine checks it and emits lock_result. */
function chooseOption(i: QuizIndex): void {
  if (ui.overlay !== "quiz" || !ui.quiz || paper.stamp || failed) return;
  const objectId = ui.quiz.objectId;
  const text = ui.quiz.options[i];
  setUi(updateQuiz(ui, (content) => ({ ...content, selected: i })));
  announce(`Answer ${String.fromCharCode(65 + i)}: ${text}`);
  if (run) {
    answerInSequence(i);
    return;
  }
  engine.dispatch({ type: "submit_answer", objectId, index: i });
}

/** Wrong answer or timeout inside a quiz sequence: same marks, roast, stamp and retry as the engine path. */
function wrongInSequence(objectId: string, hint: string): void {
  const lock = questionLock(objectId);
  const speaker = lock?.wrongSpeaker ?? "Invigilator";
  wrongCount++;
  if (hint) hintCount++;
  screenShake(5, 240);
  wrongSting();
  lockShakeFx(objectId);
  setMarks(applyPenalty(marks));
  showStamp("wrong");
  const message = `${speaker}: ${lock?.wrongMessage ?? "Wrong."}` + (hint ? ` Hint: ${hint}` : "");
  ui = updateQuiz(ui, (content) => ({ ...content, feedback: message }));
  announce(`${message} Minus 10 marks. ${marks} marks left.`);
}

/** Judge the answer app-side; the engine is called once, with its own correct index, after the last question. */
function answerInSequence(i: QuizIndex): void {
  if (!run || !batches) return;
  const items = batches[run.objectId];
  const item = items[run.index];
  if (i !== item.correctIndex) {
    wrongInSequence(run.objectId, item.hint);
    return;
  }
  correctIds.add(`${run.objectId}#${run.index}`);
  if (run.index < items.length - 1) {
    correctSting();
    showStamp("correct");
    return;
  }
  engine.dispatch({ type: "submit_answer", objectId: run.objectId, index: (questionLock(run.objectId)?.correctIndex ?? 0) as QuizIndex });
}

/** After a correct stamp mid-sequence: show the next question with a fresh timer. */
function nextInSequence(now: number): void {
  if (!run || !batches) return;
  run.index++;
  const item = batches[run.objectId][run.index];
  askedIds.add(`${run.objectId}#${run.index}`);
  setUi(
    updateQuiz(ui, (content) => ({ ...content, prompt: item.prompt, options: item.options, selected: 0 as QuizIndex, feedback: "" }))
  );
  startPaperTimer(now);
  announce(`Question ${run.index + 1} of ${batches[run.objectId].length}. ${item.prompt}`);
}

/** Timeout: submit a wrong answer through the engine so the normal wrong-answer event fires. */
function submitTimeout(now: number): void {
  if (ui.overlay !== "quiz" || !ui.quiz) return;
  const objectId = ui.quiz.objectId;
  paper.deadline = now + ANSWER_SECONDS * 1000; // guard: never fire twice if the engine ignores it
  announce("Time is up.");
  if (run && batches) {
    wrongInSequence(objectId, batches[run.objectId][run.index].hint);
    return;
  }
  engine.dispatch({
    type: "submit_answer",
    objectId,
    index: wrongIndexFor(questionLock(objectId)?.correctIndex ?? 0),
  });
}

function updatePaper(now: number): void {
  if (ui.overlay !== "quiz" || !ui.quiz) return;
  if (paper.stamp) {
    if (now < paper.until) return;
    const was = paper.stamp;
    paper.stamp = null;
    stampEl.className = "";
    stampEl.textContent = "";
    if (was === "correct" && run) {
      nextInSequence(now);
    } else if (was === "correct") {
      setUi(closePuzzle(ui));
    } else if (marks <= 0) {
      setUi(closePuzzle(ui));
      showFailed();
    } else {
      startPaperTimer(now);
    }
    return;
  }
  const remaining = paper.deadline - now;
  timerFgEl.style.strokeDashoffset = String(RING_LENGTH * (1 - timeLeftFraction(remaining)));
  timerTextEl.textContent = String(Math.max(0, Math.ceil(remaining / 1000)));
  timerRingEl.classList.toggle("low", remaining <= 5000);
  if (remaining <= 0) submitTimeout(now);
}

function showFailed(): void {
  failed = true;
  heldKeys.clear();
  failedEl.classList.remove("hidden");
  retryBtn.focus();
  announce(`Failed. You ran out of marks. Press Enter to retry this room with ${RETRY_MARKS} marks.`);
}

/** Retry: restore the engine state saved when this room was entered; marks reset to 50. */
function retryRoom(): void {
  if (!failed || !roomSnapshot) return;
  failed = false;
  failedEl.classList.add("hidden");
  engine.restore(roomSnapshot);
  setMarks(RETRY_MARKS);
  ui = createUi();
  pauseSelected = null;
  placeAtEngineTile();
  syncDom();
  announce(`Room restarted with ${RETRY_MARKS} marks.`);
}
retryBtn.addEventListener("click", retryRoom);

// --- Stealth: Hall Monitor patrol and hiding desks (app-side; the engine has no frame hook) ---
let monitor: Monitor | null = null;
let monitorCone: { x: number; y: number }[] = [];
let hiddenDesk: TilePos | null = null;
let deskTarget: TilePos | null = null;
let catches = 0;
let invulnT = 0; // seconds of catch immunity left
let redFlashT = 0; // seconds of red flash left
let debugOverlay = false; // F3 toggles; off by default

const roomDesks = (): TilePos[] => DESKS[currentRoomId] ?? [];

/** Nearest thing E would act on: an object, or a hiding desk if it is closer. */
function pickTarget(
  room: ReturnType<typeof currentRoom>,
  st: GameState
): { obj: LevelObject | null; desk: TilePos | null } {
  const obj = nearestInteractable(room, st, body.x, body.y);
  const d = nearestDesk(roomDesks(), body.x, body.y, INTERACT_RANGE);
  const objDist = obj
    ? Math.hypot((obj.position.col + 0.5) * TILE - body.x, (obj.position.row + 0.5) * TILE - body.y)
    : Infinity;
  if (d && d.dist < objDist) return { obj: null, desk: d.desk };
  return { obj, desk: null };
}

function tryHide(desk: TilePos): void {
  if (monitor && monitor.state === "chase" && monitor.seen) {
    announce("The Hall Monitor is watching you. You cannot hide.");
    return;
  }
  hiddenDesk = desk;
  body.vx = body.vy = 0;
  announce("Hidden under the desk. Press E to come out.");
}

/** Caught: -10 marks (the first catch never goes below 10), roast, back to the room's entry point. */
function onCaught(): void {
  if (invulnT > 0) return;
  invulnT = INVULN_SECONDS;
  redFlashT = 0.45;
  const next = marksAfterCatch(marks, catches);
  const roast = roastFor(catches);
  catches++;
  setMarks(next);
  screenShake(8, 300);
  wrongSting();
  hiddenDesk = null;
  const entry = roomSnapshot?.player.position ?? (engine.state as GameState).player.position;
  const c = tileCenter(entry.col, entry.row);
  body.x = c.x;
  body.y = c.y;
  body.vx = body.vy = 0;
  lastTile = { col: entry.col, row: entry.row };
  enginePlayer().position = { col: entry.col, row: entry.row };
  if (monitor) resetMonitor(monitor, currentRoomId, entry);
  snapCamera();
  if (marks <= 0) {
    showFailed();
    return;
  }
  setUi(openDialog(ui, { speaker: "Hall Monitor", text: `${roast} (-10 marks, ${marks} left)` }));
  announce(`Hall Monitor: ${roast} Minus 10 marks. ${marks} marks left. You are back at the room entrance.`);
}

const FACING_VEC: Record<Facing8, [number, number]> = {
  e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0], nw: [-1, -1], n: [0, -1], ne: [1, -1],
};

function heldInput(): Input {
  const h = (...k: string[]) => k.some((x) => heldKeys.has(x));
  return {
    left: h("a", "arrowleft"),
    right: h("d", "arrowright"),
    up: h("w", "arrowup"),
    down: h("s", "arrowdown"),
  };
}

/** Walk onto an unlocked door tile: play the door swing, push-in and fade, then change rooms. */
function beginDoorStep(tile: { col: number; row: number }): void {
  if (pendingDoor) return;
  const door = currentRoom().objects.find(
    (o) => o.type === "door" && o.position.col === tile.col && o.position.row === tile.row
  );
  pendingDoor = tile;
  body.vx = body.vy = 0;
  beginDoorExit(door?.id ?? null);
}

/** Exit sequence finished: hand the step to the engine's own move/transition logic, then arrive. */
function completeDoorExit(): void {
  const tile = pendingDoor;
  pendingDoor = null;
  if (!tile) return endDoorExit();
  const prevRoom = currentRoomId;
  stepOntoDoor(tile);
  if ((engine.state as GameState).currentRoomId === prevRoom) {
    lastTile = tile;
    return endDoorExit();
  }
  placeAtEngineTile(); // also ends the exit sequence
  startWalkIn();
  beginArrival(titleFor(currentRoomId), hudText, true);
  roomSting(currentRoomId);
  announce(`${titleFor(currentRoomId)}. ${hudText}`.trim());
}

/** The player walks in from the room's doorway (the tile below the entry point). */
function startWalkIn(): void {
  const room = currentRoom();
  const p = (engine.state as GameState).player.position;
  const grid = buildSolidGrid(room, engine.state as GameState, roomDesks());
  const row = p.row + 1;
  if (row >= room.height || grid.solid[row * grid.width + p.col]) return;
  const from = tileCenter(p.col, row);
  const to = { x: body.x, y: body.y };
  body.x = from.x;
  body.y = from.y;
  facing = "n";
  walkIn = { from, to, start: performance.now() };
  snapCamera();
}

function stepOntoDoor(tile: { col: number; row: number }): void {
  const dc = tile.col - lastTile.col;
  const dr = tile.row - lastTile.row;
  const dir = cardinalFromVector(dc, dr);
  const d = CARDINAL_DELTA[dir];
  // Engine sees the neighbouring tile the step came from.
  enginePlayer().position = { col: tile.col - d.dc, row: tile.row - d.dr };
  engine.dispatch({ type: "move", direction: dir });
  lastTile = tile;
}

function updateWorld(dt: number): void {
  const exitMs = doorExitElapsed();
  if (exitMs !== null && exitMs >= EXIT_MS) completeDoorExit();
  const st = engine.state as GameState;
  if (st.currentRoomId !== currentRoomId) placeAtEngineTile();
  const room = currentRoom();

  const frozen = ui.overlay !== null || pauseSelected !== null || failed || isTransitionActive() ||
    doorExitElapsed() !== null || walkIn !== null;
  const dir = frozen || hiddenDesk ? { x: 0, y: 0 } : inputVector(heldInput());
  if ((dir.x !== 0 || dir.y !== 0) && titleCardVisible()) skipTitleCard();
  const desks = roomDesks();
  updateVelocity(body, dir, dt);
  if (dir.x !== 0 || dir.y !== 0) facing = facingFromVector(dir.x, dir.y, facing);
  const grid = buildSolidGrid(room, st, desks);
  moveAndCollide(body, grid, dt);
  if (walkIn) {
    const t = Math.min(1, (performance.now() - walkIn.start) / WALK_IN_MS);
    body.x = walkIn.to.x;
    body.y = walkIn.from.y + (walkIn.to.y - walkIn.from.y) * t;
    body.vx = 0;
    body.vy = t < 1 ? (walkIn.to.y - walkIn.from.y) / (WALK_IN_MS / 1000) : 0;
    if (t >= 1) {
      walkIn = null;
      const end = tileAt(body.x, body.y);
      lastTile = { col: end.col, row: end.row };
    }
  }
  const speed = Math.hypot(body.vx, body.vy);
  walkPhase += speed * dt * 0.06;
  // One footstep (sound + dust puff) per half walk cycle.
  const step = Math.floor(walkPhase / Math.PI);
  if (step !== stepIndex) {
    stepIndex = step;
    if (speed > 30) {
      const t = tileAt(body.x, body.y);
      footstep(footstepKind(t.col, t.row));
      if (!prefersReducedMotion()) spawnPuff(puffs, body.x, body.y + 22);
    }
  }
  stepPuffs(puffs, dt * 1000);
  // Beam direction follows the facing, turning smoothly the short way round.
  const f = FACING_VEC[facing];
  const want = Math.atan2(f[1], f[0]);
  let da = want - lightAngle;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  lightAngle += da * (1 - Math.exp(-14 * dt));

  const tile = tileAt(body.x, body.y);
  if (!walkIn && (tile.col !== lastTile.col || tile.row !== lastTile.row)) {
    if (walkableDoorAt(room, st, tile.col, tile.row)) {
      beginDoorStep(tile);
    } else {
      lastTile = tile;
      enginePlayer().position = { col: tile.col, row: tile.row };
    }
  }

  const now = engine.state as GameState;
  if (now.currentRoomId !== currentRoomId) {
    placeAtEngineTile();
  }
  const r = currentRoom();
  const vp = viewport();
  updateCamera(
    camera, body, viewSize(vp.w, vp.h),
    { w: r.width * TILE_PX, h: r.height * TILE_PX }, dt
  );
  if (!frozen && invulnT > 0) invulnT = Math.max(0, invulnT - dt);
  if (monitor) {
    const lamp =
      lightLevel(
        body.x, body.y,
        { on: false, x: -1e6, y: -1e6, angle: 0 },
        lightsForRoom(r), performance.now()
      ) > 0.3;
    const range = visionRange(flashlightOn, lamp);
    if (!frozen) {
      const doors = r.objects.filter((o) => o.type === "door").map((o) => o.position);
      const ev = updateMonitor(monitor, dt, {
        grid,
        pathGrid: withBlocked(grid, doors),
        waypoints: MONITOR_WAYPOINTS[r.id],
        player: { x: body.x, y: body.y },
        hidden: hiddenDesk !== null,
        range,
      });
      if (ev.alerted) {
        alertPing();
        screenShake(2, 120);
        announce("The Hall Monitor spotted you! Run, or hide under a desk.");
      }
      if (ev.caught && invulnT <= 0) onCaught();
    }
    monitorCone = visionCone(monitor, grid, range);
  }
  if (frozen || hiddenDesk) {
    targetId = null;
    deskTarget = null;
  } else {
    const pick = pickTarget(r, now);
    targetId = pick.obj?.id ?? null;
    deskTarget = pick.desk;
  }
}

/** Run the engine's interaction for `obj`, giving it the tile under the player when the
 *  object is on an adjacent tile, otherwise the neighbour tile of the object that faces the player. */
function interactWith(obj: LevelObject): void {
  const under = tileAt(body.x, body.y);
  const dc = obj.position.col - under.col;
  const dr = obj.position.row - under.row;
  let pos = under;
  let dir: Direction;
  if (Math.abs(dc) + Math.abs(dr) === 1) {
    dir = dc > 0 ? "east" : dc < 0 ? "west" : dr > 0 ? "south" : "north";
  } else {
    const c = tileCenter(obj.position.col, obj.position.row);
    dir = cardinalFromVector(c.x - body.x, c.y - body.y);
    const d = CARDINAL_DELTA[dir];
    pos = { col: obj.position.col - d.dc, row: obj.position.row - d.dr };
  }
  const p = enginePlayer();
  p.position = pos;
  p.facing = dir;
  activeTargetId = obj.id;
  engine.dispatch({ type: "interact" });
  const after = enginePlayer();
  if ((engine.state as GameState).currentRoomId === currentRoomId) {
    after.position = { col: under.col, row: under.row };
  }
}

function handleInteractKey(): void {
  if (isTransitionActive()) return;
  const st = engine.state as GameState;
  const room = currentRoom();
  let obj: LevelObject | null = null;
  if (hiddenDesk && ui.overlay === null) {
    hiddenDesk = null;
    announce("You step out from under the desk.");
    return;
  }
  if (ui.overlay !== null) {
    // Continue the conversation in progress (or advance narration).
    obj = room.objects.find((o) => o.id === activeTargetId) ?? null;
    if (!obj) {
      engine.dispatch({ type: "interact" });
      return;
    }
  } else {
    const pick = pickTarget(room, st);
    if (pick.desk) {
      tryHide(pick.desk);
      return;
    }
    obj = pick.obj;
  }
  if (obj) interactWith(obj);
}

function render(): void {
  const world: WorldView = {
    player: { x: body.x, y: body.y, vx: body.vx, vy: body.vy, facing, walkPhase },
    camera,
    shake,
    targetId,
    flashlight: { on: flashlightOn, angle: lightAngle },
    puffs,
    monitor: monitor
      ? {
          x: monitor.x,
          y: monitor.y,
          angle: monitor.angle,
          state: monitor.state,
          suspicion: monitor.suspicion,
          cone: monitorCone,
        }
      : null,
    desks: roomDesks(),
    hiddenDesk,
    deskTarget,
  };
  drawRoom(
    ctx!,
    engine.state as GameState,
    level,
    pauseSelected === null
      ? null
      : { options: PAUSE_OPTIONS, selected: pauseSelected },
    ui.overlay === "dialog" ? ui.dialog : null,
    world
  );
  drawCatchFlashAndDebug();
}

function drawCatchFlashAndDebug(): void {
  const c = ctx!;
  if (redFlashT > 0 && !prefersReducedMotion()) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = `rgba(220,20,20,${Math.min(0.5, redFlashT)})`;
    c.fillRect(0, 0, canvas!.width, canvas!.height);
    c.restore();
  }
  if (!debugOverlay) return;
  const dist = monitor ? Math.hypot(body.x - monitor.x, body.y - monitor.y) : 0;
  const lines = monitor
    ? [
        `monitor: ${monitor.state}`,
        `speed: ${monitor.speed.toFixed(0)} px/s`,
        `dist to player: ${dist.toFixed(0)} px`,
        `catch radius: ${CATCH_DIST.toFixed(0)} px`,
        `invulnerable: ${invulnT.toFixed(1)}s`,
      ]
    : ["no monitor in this room"];
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = "rgba(0,0,0,0.7)";
  c.fillRect(8, 8, 250, 14 + lines.length * 18);
  c.fillStyle = "#7CFC00";
  c.font = "14px monospace";
  c.textBaseline = "top";
  lines.forEach((l, i) => c.fillText(l, 16, 14 + i * 18));
  c.restore();
}

function redraw(): void {
  if (currentRoomId && mode !== "intro") render();
}

let lastFrame = performance.now();
function frame(now: number): void {
  const dtMs = Math.min(now - lastFrame, 100);
  lastFrame = now;
  if (currentRoomId && mode === "playing") {
    updateTyper(now);
    updatePaper(now);
    updateWorld(Math.min(dtMs / 1000, 1 / 30));
    redFlashT = Math.max(0, redFlashT - dtMs / 1000);
    const s = stepShake(dtMs);
    shake = prefersReducedMotion() ? { x: 0, y: 0 } : s;
    render();
    const fade = 1 - (now - gameFadeStart) / FADE_IN_MS;
    if (fade > 0) {
      ctx!.save();
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.fillStyle = `rgba(0,0,0,${fade})`;
      ctx!.fillRect(0, 0, canvas!.width, canvas!.height);
      ctx!.restore();
    }
  } else if (mode === "intro") {
    intro.frame(ctx!, canvas!.width, canvas!.height, now);
  }
  requestAnimationFrame(frame);
}

/** Restart path shared by the win screen and the pause menu. */
function restartGame(): void {
  clockStart = Date.now();
  ui = createUi();
  pauseSelected = null;
  engine.restart();
  catches = 0;
  resetRunStats();
  failed = false;
  failedEl.classList.add("hidden");
  paper.stamp = null;
  stampEl.className = "";
  stampEl.textContent = "";
  setMarks(START_MARKS);
  roomSnapshot = engine.save();
  placeAtEngineTile();
  beginArrival(titleFor(currentRoomId), hudText, true);
  roomSting(currentRoomId);
  syncDom();
  redraw();
}

// --- Ending: report card, credits, end screen (player chooses what happens next) ---
const ending = createEnding({
  onPlayAgain: () => {
    ending.hide();
    restartGame();
    setMode("playing");
  },
  onBackToTitle: () => {
    quitToTitleFrom(() => ending.hide());
  },
});
function startEnding(): void {
  const elapsedMs = ui.win?.elapsedMs ?? Date.now() - clockStart;
  const report = buildReport({
    asked: askedIds.size,
    correct: correctIds.size,
    wrong: wrongCount,
    hints: hintCount,
    caught: catches,
    elapsedMs,
  });
  heldKeys.clear();
  ui = createUi();
  syncDom();
  setMode("ending");
  ending.show(report);
}
winEl.addEventListener("click", () => {
  if (ui.overlay === "win") startEnding();
});

// --- Engine events → UI + redraw -------------------------------------------

const onEngineEvent = (ev: Parameters<Parameters<typeof engine.on>[0]>[0]): void => {
  
  switch (ev.type) {
    case "dialog_text": {
      // Ghost speech whispers; notes and terminals rustle. Narration stays silent.
      if (ev.speaker && ev.speaker.toLowerCase().includes("invigilator")) ghostWhisper();
      else if (!ev.speaker && ev.objectId !== "intro" && ev.objectId !== "entry") paperRustle();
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
      ui = openWin(ui, { lines: ev.lines, moves: ev.moves, elapsedMs });
      announce(
        `Invigilator: ${ev.lines.join(" ")} Press Enter for your report card.`
      );
      break;
    }

    case "inventory_opened": {
      announce("Inventory opened.");
      break;
    }

    case "item_picked_up": {
      announce(`Picked up ${ev.name}.`);
      paperRustle();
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
            ` Four options. Press A to D, or click one. You have ${ANSWER_SECONDS} seconds.`
        );
        if (batches?.[ev.objectId]) {
          run = { objectId: ev.objectId, index: 0 };
          askedIds.add(`${ev.objectId}#0`);
        } else askedIds.add(ev.objectId);
        startPaperTimer();
      }
      break;
    }

    case "lock_result": {
      queueMicrotask(saveGame); // after the handler has updated marks
      if (ev.unlocked) correctSting();
      else {
        screenShake(5, 240);
        wrongSting();
        lockShakeFx(ev.objectId);
      }
      if (!ev.unlocked && ev.hint) hintCount++;
      if (!ev.unlocked && ui.overlay === "quiz") wrongCount++;
      if (ev.unlocked) {
        announce("Unlocked.");
        if (ui.overlay === "quiz") {
          if (run) run = null; // the last question was already counted
          else correctIds.add(ui.quiz?.objectId ?? "");
          showStamp("correct");
        }
        else ui = closeDialog(ui);
      } else if (ui.overlay === "keypad" && ui.keypad) {
        // Wrong code: feedback inside the keypad; retry unlimited (Req 5.4).
        const message = ev.message + (ev.hint ? ` Hint: ${ev.hint}` : "");
        ui = updateKeypad(ui, (content) => ({ ...content, feedback: message }));
        announce(
          (ev.speaker ? `${ev.speaker}: ` : "") + message
        );
      } else if (ui.overlay === "quiz" && ui.quiz) {
        // Wrong answer: feedback + hint inside the quiz; retry unlimited.
        // Wrong answer or timeout: -10 marks, red X, the Invigilator's roast from the level JSON.
        setMarks(applyPenalty(marks));
        showStamp("wrong");
        const message =
          `${ev.speaker ?? "Invigilator"}: ${ev.message}` + (ev.hint ? ` Hint: ${ev.hint}` : "");
        ui = updateQuiz(ui, (content) => ({ ...content, feedback: message }));
        announce(`${message} Minus 10 marks. ${marks} marks left.`);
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

    case "state_changed": {
      hudText = ev.hudText ?? "";
      break;
    }

    case "room_changed": {
      roomSnapshot = engine.save();
      saveGame();
      screenShake(2, 150);
      doorCreak();
      break;
    }

    case "door_unlocked": {
      lockClick();
      unlockFx(ev.objectId);
      announce("The door unlocks.");
      screenShake(4, 220);
      doorCreak();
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
};
engine.on(onEngineEvent);

// Begin the game after the bus subscription so intro lines are received.
engine.start();
roomSnapshot = engine.save();
placeAtEngineTile();
beginArrival(titleFor(currentRoomId), hudText, true);

// --- Keyboard handler (app owns DOM, engine never touches it) -------------

// Intro cutscene: Space or Escape skips (ignoring the press that chose PLAY).
window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (mode !== "intro") return;
  e.preventDefault();
  if (intro.holding) {
    if (isContinueKey(e) || e.key === "Escape") intro.continue();
    return;
  }
  if (isSkipKey(e) && performance.now() - introStartedAt > 250) intro.skip();
});
// A click or tap on the title card continues too.
window.addEventListener("pointerdown", () => {
  if (mode === "intro" && intro.holding) intro.continue();
});
// Held movement keys (WASD / arrows) are read by the game loop each frame.
const MOVE_KEY_NAMES = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
window.addEventListener("keydown", (e: KeyboardEvent) => {
  unlockSfx();
  if (mode !== "playing" || title.blocksGame()) return;
  const k = e.key.toLowerCase();
  if (MOVE_KEY_NAMES.has(k)) heldKeys.add(k);
  if (e.key === "F3") {
    e.preventDefault();
    debugOverlay = !debugOverlay;
    return;
  }
  if (k === "f" && !e.repeat && ui.overlay === null && pauseSelected === null) {
    flashlightOn = !flashlightOn;
    announce(flashlightOn ? "Flashlight on" : "Flashlight off");
  }
});
window.addEventListener("keyup", (e: KeyboardEvent) => {
  heldKeys.delete(e.key.toLowerCase());
});
window.addEventListener("blur", () => heldKeys.clear());

window.addEventListener("keydown", (e: KeyboardEvent) => {
  if (mode !== "playing" || title.blocksGame()) return;
  if (failed) {
    e.preventDefault();
    if (e.key === "Enter" || e.key === " " || e.key === "r" || e.key === "R") retryRoom();
    return;
  }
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
    } else if (result.kind === "choose" && result.option === "Settings") {
      title.openSettings();
    } else if (result.kind === "choose") {
      quitToTitle();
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

  if (ui.overlay === "quiz" && ui.quiz) {
    const choice = letterToIndex(e.key);
    if (choice !== null && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      chooseOption(choice);
      return;
    }
    if (paper.stamp) {
      e.preventDefault(); // the stamp is showing; ignore input until it fades
      return;
    }
  }

  // While a line is still typing, E / Enter / Space completes it instead of advancing.
  if ((e.key === "e" || e.key === "E" || e.key === "Enter" || e.key === " ") && completeTyping()) {
    e.preventDefault();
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
      // Movement is free and handled by the game loop, not by tile steps.
      if (action.type === "move") return;
      if (action.type === "interact") {
        handleInteractKey();
        return;
      }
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
    // Enter moves on to the report card. Nothing restarts automatically.
    if (key === "Enter") startEnding();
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

initAudio(announce, () => monitor?.state === "chase");
// --- Initial draw + resize ---
window.addEventListener("resize", resizeCanvas);
resizeCanvas();
requestAnimationFrame(frame);
