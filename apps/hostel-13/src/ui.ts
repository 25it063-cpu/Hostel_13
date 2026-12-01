// ui.ts — pure app-side UI state and key routing for overlays.
// No DOM, no engine imports: testable in isolation (Requirement 8.1–8.7).
// The overlay union includes "keypad" and "quiz" so Task 6 can add them
// without restructuring this routing.

export type OverlayKind = "dialog" | "inventory" | "keypad" | "quiz";

/** Content of the dialog box while it is open. */
export interface DialogContent {
  speaker?: string;
  text: string;
  /** Set for multi-line ghost conversations; absent for notes/terminals/lock messages. */
  lineIndex?: number;
  lineCount?: number;
}

/** App-owned UI state (never part of GameState). */
export interface AppUi {
  overlay: OverlayKind | null;
  dialog: DialogContent | null;
}

export function createUi(): AppUi {
  return { overlay: null, dialog: null };
}

/** Open (or replace) the dialog box. Closes any other overlay. */
export function openDialog(ui: AppUi, content: DialogContent): AppUi {
  return { overlay: "dialog", dialog: content };
}

/** Close the dialog box (Requirements 3.3, 8.1: advancing past the last
 *  line, or dismissing a single-line dialog, closes the box). */
export function closeDialog(ui: AppUi): AppUi {
  return { overlay: null, dialog: null };
}

/** Toggle the inventory overlay (Requirement 8.2). */
export function toggleInventory(ui: AppUi): AppUi {
  return ui.overlay === "inventory"
    ? { overlay: null, dialog: null }
    : { overlay: "inventory", dialog: null };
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

  // Movement is ALWAYS ignored while any overlay is open (Requirement 8.6).
  if (MOVE_KEYS.has(key)) {
    return "ignore";
  }

  switch (ui.overlay) {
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

    // Task 6 adds digit/arrow/1-4/Enter routing for these overlays.
    case "keypad":
    case "quiz":
      return "ignore";
  }
}
