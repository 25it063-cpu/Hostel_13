// ui.test.ts — unit tests for the pure app-side overlay state and key
// routing. Validates: Requirements 8.1, 8.2, 8.6 (movement ignored while
// any overlay is open; dialog advance; inventory toggle).

import { describe, it, expect } from "vitest";
import {
  createUi,
  openDialog,
  closeDialog,
  toggleInventory,
  openKeypad,
  openQuiz,
  updateKeypad,
  updateQuiz,
  closePuzzle,
  isOverlayOpen,
  routeKey,
  openWin,
  formatElapsed,
} from "./ui.js";

describe("app ui overlay state", () => {
  it("starts with no overlay open", () => {
    const ui = createUi();
    expect(isOverlayOpen(ui)).toBe(false);
    expect(ui.dialog).toBeNull();
  });

  it("openDialog replaces any overlay with the dialog box", () => {
    let ui = createUi();
    ui = toggleInventory(ui);
    expect(ui.overlay).toBe("inventory");
    ui = openDialog(ui, { speaker: "Invigilator", text: "Hello.", lineIndex: 0, lineCount: 3 });
    expect(ui.overlay).toBe("dialog");
    expect(ui.dialog?.speaker).toBe("Invigilator");
    expect(ui.dialog?.lineCount).toBe(3);
  });

  it("closeDialog clears the overlay and dialog content", () => {
    let ui = openDialog(createUi(), { text: "A note." });
    ui = closeDialog(ui);
    expect(isOverlayOpen(ui)).toBe(false);
    expect(ui.dialog).toBeNull();
  });

  it("toggleInventory opens and closes the inventory overlay", () => {
    let ui = createUi();
    ui = toggleInventory(ui);
    expect(ui.overlay).toBe("inventory");
    ui = toggleInventory(ui);
    expect(ui.overlay).toBeNull();
  });
});

describe("key routing while overlays are open", () => {

  it("routes every key to the engine when no overlay is open", () => {
    const ui = createUi();
    expect(routeKey("w", ui)).toBe("engine");
    expect(routeKey("e", ui)).toBe("engine");
    expect(routeKey("i", ui)).toBe("engine");
  });

  it("ignores WASD movement keys while any overlay is open (Req 8.6)", () => {
    const dialog = openDialog(createUi(), { text: "Hi", lineIndex: 0, lineCount: 2 });
    const inventory = toggleInventory(createUi());
    const keypad = openKeypad(createUi(), "door_9");
    const quiz = openQuiz(createUi(), "door_2", "Q?", ["a", "b", "c", "d"]);
    for (const ui of [dialog, inventory, keypad, quiz]) {
      for (const key of ["w", "a", "s", "d", "W", "A", "S", "D"]) {
        expect(routeKey(key, ui)).toBe("ignore");
      }
    }
  });

  it("arrows are ignored in dialog, inventory and keypad (Req 8.6)", () => {
    const dialog = openDialog(createUi(), { text: "Hi", lineIndex: 0, lineCount: 2 });
    const inventory = toggleInventory(createUi());
    const keypad = openKeypad(createUi(), "door_9");
    for (const ui of [dialog, inventory, keypad]) {
      for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
        expect(routeKey(key, ui)).toBe("ignore");
      }
    }
  });

  it("keypad: digits, Backspace, Enter and Escape are consumed app-side (Req 8.3)", () => {
    const ui = openKeypad(createUi(), "door_9");
    for (const key of ["0", "5", "9", "Backspace", "Enter", "Escape"]) {
      expect(routeKey(key, ui)).toBe("consume");
    }
    // Everything else (movement, letters) is swallowed.
    for (const key of ["w", "e", "i", "ArrowUp", "-"]) {
      expect(routeKey(key, ui)).toBe("ignore");
    }
  });

  it("quiz: 1–4, arrows, Enter and Escape are consumed app-side (Req 8.4)", () => {
    const ui = openQuiz(createUi(), "door_2", "Q?", ["a", "b", "c", "d"]);
    for (const key of ["1", "2", "3", "4", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "Escape"]) {
      expect(routeKey(key, ui)).toBe("consume");
    }
    // WASD and other keys are swallowed while the quiz is open.
    for (const key of ["w", "a", "s", "d", "e", "i", "q"]) {
      expect(routeKey(key, ui)).toBe("ignore");
    }
  });

  it("multi-line dialog: E/Enter route to the engine to advance (Req 8.1)", () => {
    const ui = openDialog(createUi(), { text: "line", lineIndex: 0, lineCount: 3 });
    expect(routeKey("e", ui)).toBe("engine");
    expect(routeKey("Enter", ui)).toBe("engine");
  });

  it("single-line dialog: E/Enter are consumed app-side to close the box", () => {
    const ui = openDialog(createUi(), { text: "A note." });
    expect(routeKey("e", ui)).toBe("consume");
    expect(routeKey("Enter", ui)).toBe("consume");
  });

  it("dialog: I and Escape are consumed app-side", () => {
    const ui = openDialog(createUi(), { text: "x", lineIndex: 0, lineCount: 2 });
    expect(routeKey("i", ui)).toBe("consume");
    expect(routeKey("I", ui)).toBe("consume");
    expect(routeKey("Escape", ui)).toBe("consume");
  });

  it("inventory: I, Enter, E and Escape close the overlay; other keys are swallowed", () => {
    const ui = toggleInventory(createUi());
    expect(routeKey("i", ui)).toBe("consume");
    expect(routeKey("Enter", ui)).toBe("consume");
    expect(routeKey("e", ui)).toBe("consume");
    expect(routeKey("Escape", ui)).toBe("consume");
    expect(routeKey("q", ui)).toBe("ignore");
  });
});

describe("keypad and quiz overlay state", () => {
  it("openKeypad replaces any overlay with a fresh empty buffer (Req 8.3)", () => {
    let ui = openDialog(createUi(), { text: "locked" });
    ui = openKeypad(ui, "door_9", "Four digits needed.", "Keypad");
    expect(ui.overlay).toBe("keypad");
    expect(ui.keypad?.objectId).toBe("door_9");
    expect(ui.keypad?.buffer.digits).toBe("");
    expect(ui.keypad?.message).toBe("Four digits needed.");
    expect(ui.keypad?.speaker).toBe("Keypad");
    expect(ui.dialog).toBeNull();
  });

  it("updateKeypad updates the buffer and feedback without closing the overlay", () => {
    let ui = openKeypad(createUi(), "door_9");
    ui = updateKeypad(ui, (c) => ({
      ...c,
      buffer: { digits: c.buffer.digits + "06" },
    }));
    expect(ui.keypad?.buffer.digits).toBe("06");
    ui = updateKeypad(ui, (c) => ({ ...c, feedback: "Wrong code." }));
    expect(ui.keypad?.feedback).toBe("Wrong code.");
    expect(ui.overlay).toBe("keypad");
  });

  it("updateKeypad is a no-op when the keypad is not open", () => {
    const ui = toggleInventory(createUi());
    expect(updateKeypad(ui, (c) => ({ ...c, buffer: { digits: "1" } }))).toBe(ui);
  });

  it("openQuiz starts with option 0 selected and holds prompt and options (Req 8.4/8.5)", () => {
    const ui = openQuiz(
      createUi(),
      "door_2",
      "What error?",
      ["a", "b", "c", "d"],
      "The door hums.",
      "Ghost"
    );
    expect(ui.overlay).toBe("quiz");
    expect(ui.quiz?.selected).toBe(0);
    expect(ui.quiz?.prompt).toBe("What error?");
    expect(ui.quiz?.options).toEqual(["a", "b", "c", "d"]);
    expect(ui.quiz?.speaker).toBe("Ghost");
  });

  it("updateQuiz changes the selection in place, clamped content stays 0..3", () => {
    let ui = openQuiz(createUi(), "door_2", "Q?", ["a", "b", "c", "d"]);
    ui = updateQuiz(ui, (c) => ({ ...c, selected: 3 }));
    expect(ui.quiz?.selected).toBe(3);
    ui = updateQuiz(ui, (c) => ({ ...c, feedback: "Nope." }));
    expect(ui.quiz?.feedback).toBe("Nope.");
    expect(ui.quiz?.selected).toBe(3);
    expect(updateQuiz(toggleInventory(createUi()), () => {
      throw new Error("must not run");
    }).overlay).toBe("inventory");
  });

  it("closePuzzle clears keypad and quiz and returns to gameplay", () => {
    let ui = openKeypad(createUi(), "door_9");
    ui = closePuzzle(ui);
    expect(isOverlayOpen(ui)).toBe(false);
    expect(ui.keypad).toBeNull();
    ui = openQuiz(createUi(), "door_2", "Q?", ["a", "b", "c", "d"]);
    ui = closePuzzle(ui);
    expect(isOverlayOpen(ui)).toBe(false);
    expect(ui.quiz).toBeNull();
  });

  it("openKeypad/openQuiz close a previously open dialog", () => {
    let ui = openDialog(createUi(), { text: "x" });
    ui = openQuiz(ui, "door_2", "Q?", ["a", "b", "c", "d"]);
    expect(ui.overlay).toBe("quiz");
    ui = openDialog(ui, { text: "y" });
    expect(ui.overlay).toBe("dialog");
    expect(ui.quiz).toBeNull();
  });
});

describe("win screen (Req 7.1, 7.3)", () => {
  it("holds the win text, moves and elapsed time", () => {
    const ui = openWin(createUi(), { lines: ["You got out."], moves: 42, elapsedMs: 125000 });
    expect(ui.overlay).toBe("win");
    expect(ui.win?.lines).toEqual(["You got out."]);
    expect(ui.win?.moves).toBe(42);
    expect(formatElapsed(ui.win!.elapsedMs)).toBe("2:05");
  });

  it("Enter restarts (consumed app-side); every other key is ignored", () => {
    const ui = openWin(createUi(), { lines: [], moves: 0, elapsedMs: 0 });
    expect(routeKey("Enter", ui)).toBe("consume");
    for (const key of ["e", "w", "Escape", "i", " "]) {
      expect(routeKey(key, ui)).toBe("ignore");
    }
    // main.ts handles the consumed Enter by resetting to createUi().
    expect(isOverlayOpen(createUi())).toBe(false);
  });
});
