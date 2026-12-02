// ui.ts — pure app-side UI state and key routing for overlays.
// No DOM, no engine imports: testable in isolation (Requirement 8.1–8.7).
// The overlay union includes "keypad" and "quiz" so Task 6 can add them
// without restructuring this routing.

import {
  type KeypadBuffer,
  createKeypadBuffer,
  handleKeypadKey,
  isDigitKey,
} from "./keypad.js";
import {
  type QuizIndex,
  clampQuizIndex,
  isQuizDigitKey,
  isQuizArrowKey,
} from "./quiz.js";

export type OverlayKind = "dialog" | "inventory" | "keypad" | "quiz" | "win";

/** Win screen content: win text, engine move count and app-clock time. */
export interface WinContent {
  lines: string[];
  moves: number;
  elapsedMs: number;
}

/** Format elapsed milliseconds as m:ss. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = total % 60;
  return `${Math.floor(total / 60)}:${s < 10 ? "0" : ""}${s}`;
}

/** Content of the dialog box while it is open. */
export interface DialogContent {
  speaker?: string;
  text: string;
  /** Set for multi-line ghost conversations; absent for notes/terminals/lock messages. */
  lineIndex?: number;
  lineCount?: number;
}

/** Keypad overlay content (Requirement 8.3): the locked target plus the
 *  running digit buffer and any wrong-code feedback. */
export interface KeypadContent {
  objectId: string;
  message?: string;
  speaker?: string;
  buffer: KeypadBuffer;
  feedback?: string;
}

/** Quiz overlay content (Requirements 8.4, 8.5): the question, its four
 *  options, the currently selected option index and any wrong feedback. */
export interface QuizContent {
  objectId: string;
  prompt: string;
  options: [string, string, string, string];
  message?: string;
  speaker?: string;
  selected: QuizIndex;
  feedback?: string;
}

/** App-owned UI state (never part of GameState). */
export interface AppUi {
  overlay: OverlayKind | null;
  dialog: DialogContent | null;
  keypad: KeypadContent | null;
  quiz: QuizContent | null;
  win?: WinContent | null;
}

export function createUi(): AppUi {
  return { overlay: null, dialog: null, keypad: null, quiz: null };
}

/** Show the win screen (replaces any other overlay). */
export function openWin(ui: AppUi, content: WinContent): AppUi {
  return { overlay: "win", dialog: null, keypad: null, quiz: null, win: content };
}

/** Open (or replace) the dialog box. Closes any other overlay. */
export function openDialog(ui: AppUi, content: DialogContent): AppUi {
  return { overlay: "dialog", dialog: content, keypad: null, quiz: null };
}

/** Close the dialog box (Requirements 3.3, 8.1: advancing past the last
 *  line, or dismissing a single-line dialog, closes the box). */
export function closeDialog(ui: AppUi): AppUi {
  return { overlay: null, dialog: null, keypad: null, quiz: null };
}

/** Toggle the inventory overlay (Requirement 8.2). */
export function toggleInventory(ui: AppUi): AppUi {
  return ui.overlay === "inventory"
    ? { overlay: null, dialog: null, keypad: null, quiz: null }
    : { overlay: "inventory", dialog: null, keypad: null, quiz: null };
}

/** Open the keypad overlay for a locked code door (lock_prompt, kind
 *  "code"). The locked message is shown together with the keypad. */
export function openKeypad(
  ui: AppUi,
  objectId: string,
  message?: string,
  speaker?: string
): AppUi {
  return {
    overlay: "keypad",
    dialog: null,
    quiz: null,
    keypad: {
      objectId,
      message,
      speaker,
      buffer: createKeypadBuffer(),
    },
  };
}

/** Update the keypad overlay (digit buffer / feedback) without touching
 *  any other overlay. No-op when the keypad is not open. */
export function updateKeypad(
  ui: AppUi,
  update: (content: KeypadContent) => KeypadContent
): AppUi {
  if (ui.overlay !== "keypad" || !ui.keypad) return ui;
  return { ...ui, keypad: update(ui.keypad) };
}

/** Open the quiz overlay for a locked question door (lock_prompt, kind
 *  "question"), selection starting at option 0. */
export function openQuiz(
  ui: AppUi,
  objectId: string,
  prompt: string,
  options: [string, string, string, string],
  message?: string,
  speaker?: string
): AppUi {
  return {
    overlay: "quiz",
    dialog: null,
    keypad: null,
    quiz: {
      objectId,
      prompt,
      options,
      message,
      speaker,
      selected: 0,
    },
  };
}

/** Update the quiz overlay (selection / feedback) without touching any
 *  other overlay. No-op when the quiz is not open. */
export function updateQuiz(
  ui: AppUi,
  update: (content: QuizContent) => QuizContent
): AppUi {
  if (ui.overlay !== "quiz" || !ui.quiz) return ui;
  return { ...ui, quiz: update(ui.quiz) };
}

/** Close any open keypad/quiz overlay, returning to gameplay. */
export function closePuzzle(ui: AppUi): AppUi {
  return { overlay: null, dialog: null, keypad: null, quiz: null };
}

/** True while ANY overlay blocks gameplay (Requirement 8.6 support). */
export function isOverlayOpen(ui: AppUi): boolean {
  return ui.overlay !== null;
}

const MOVE_KEYS = new Set([
  "w", "W", "a", "A", "s", "S", "d", "D",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

const CONFIRM_KEYS = new Set(["e", "E", "Enter"]);

/**
 * Route a raw key given the current UI state.
 *
 * - "engine": forward through mapKeyToAction to the engine.
 * - "consume": the overlay handles the key app-side (main.ts acts).
 * - "ignore": swallow the key — movement keys are ignored while any
 *   overlay is open (dialog, inventory, later keypad/quiz).
 */
export function routeKey(
  key: string,
  ui: AppUi
): "engine" | "consume" | "ignore" {
  if (ui.overlay === null) {
    return "engine";
  }

  // Movement is ignored while any overlay is open (Requirement 8.6) —
  // EXCEPT the arrow keys inside the quiz, which select options
  // (Requirement 8.4).
  if (MOVE_KEYS.has(key) && !(ui.overlay === "quiz" && isQuizArrowKey(key))) {
    return "ignore";
  }

  switch (ui.overlay) {
    case "win": {
      // Only Enter restarts; every other key is swallowed.
      return key === "Enter" ? "consume" : "ignore";
    }

    case "dialog": {
      if (key === "i" || key === "I" || key === "Escape") {
        return "consume";
      }
      if (CONFIRM_KEYS.has(key)) {
        // Multi-line ghost conversations advance through the engine
        // (E is advance_dialog); single-line dialogs (notes, terminals,
        // lock messages) close app-side on the confirming key.
        return ui.dialog?.lineCount !== undefined ? "engine" : "consume";
      }
      return "ignore";
    }

    case "inventory": {
      // I, Enter, E or Escape close the overlay; everything else is swallowed.
      if (key === "i" || key === "I" || key === "Escape" || CONFIRM_KEYS.has(key)) {
        return "consume";
      }
      return "ignore";
    }

    case "keypad": {
      // Digits, Backspace, Enter (submit) and Escape are handled app-side
      // via the keypad helper (Requirement 8.3); movement and letters are
      // ignored while the keypad is open (Requirement 8.6).
      if (isDigitKey(key) || key === "Backspace" || key === "Enter" || key === "Escape") {
        return "consume";
      }
      return "ignore";
    }

    case "quiz": {
      // 1–4, arrows, Enter (submit) and Escape are handled app-side via
      // the quiz helper (Requirement 8.4). WASD movement is ignored
      // (Requirement 8.6) while the quiz is open; arrows select options.
      if (
        isQuizDigitKey(key) ||
        isQuizArrowKey(key) ||
        key === "Enter" ||
        key === "Escape"
      ) {
        return "consume";
      }
      return "ignore";
    }
  }
}
