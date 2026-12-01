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
import { drawRoom } from "./renderer.js";
import {
  type AppUi,
  createUi,
  openDialog,
  closeDialog,
  toggleInventory,
  routeKey,
} from "./ui.js";

// --- Canvas setup ---
const canvas = document.getElementById("game") as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error("Canvas element #game not found.");
}

const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("2D context unavailable.");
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
const announcerEl = document.getElementById("announcer")!;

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
}

function setUi(next: AppUi): void {
  ui = next;
  syncDom();
}

function redraw(): void {
  drawRoom(ctx!, engine.state as GameState, level);
}

// --- Engine events → UI + redraw -------------------------------------------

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

    case "lock_result": {
      if (ev.unlocked) {
        announce("Unlocked.");
        ui = closeDialog(ui);
      } else {
        // Locked feedback: dialog box (with optional speaker) + announcement.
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
  if (key === "i" || key === "I") {
    engine.dispatch({ type: "open_inventory" });
    setUi(toggleInventory(ui));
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

// --- Initial draw ---
redraw();
