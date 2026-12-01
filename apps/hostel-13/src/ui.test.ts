// ui.test.ts — unit tests for the pure app-side overlay state and key
// routing. Validates: Requirements 8.1, 8.2, 8.6 (movement ignored while
// any overlay is open; dialog advance; inventory toggle).

import { describe, it, expect } from "vitest";
import {
  createUi,
  openDialog,
  closeDialog,
  toggleInventory,
  isOverlayOpen,
  routeKey,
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
    ui = openDialog(ui, { speaker: "Byte", text: "Hello.", lineIndex: 0, lineCount: 3 });
    expect(ui.overlay).toBe("dialog");
    expect(ui.dialog?.speaker).toBe("Byte");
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
  const moveKeys = ["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

  it("routes every key to the engine when no overlay is open", () => {
    const ui = createUi();
    expect(routeKey("w", ui)).toBe("engine");
    expect(routeKey("e", ui)).toBe("engine");
    expect(routeKey("i", ui)).toBe("engine");
  });

  it("ignores ALL movement keys while any overlay is open (Req 8.6)", () => {
    const dialog = openDialog(createUi(), { text: "Hi", lineIndex: 0, lineCount: 2 });
    const inventory = toggleInventory(createUi());
    const keypad = { overlay: "keypad", dialog: null } as const;
    const quiz = { overlay: "quiz", dialog: null } as const;
    for (const ui of [dialog, inventory, keypad, quiz]) {
      for (const key of moveKeys) {
        expect(routeKey(key, ui as never)).toBe("ignore");
      }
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
