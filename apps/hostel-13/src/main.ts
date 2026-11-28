// main.ts — Hostel 13 canvas app entry point.
// Loads the demo level, creates the engine, wires keyboard → dispatch,
// and redraws the canvas on every WraithEvent.

import { loadLevel, createEngineWorld, mapKeyToAction, demoLevelJson } from "wraith-engine";
import { drawRoom } from "./renderer.js";

// --- Canvas setup ---
const canvas = document.getElementById("game") as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error("Canvas element #game not found.");
}

const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("2D context unavailable.");
}

// --- Engine bootstrap ---
const level = loadLevel(JSON.stringify(demoLevelJson));
const engine = createEngineWorld(level);

// --- Redraw callback ---
function redraw(): void {
  drawRoom(ctx!, engine.state as import("wraith-engine").GameState, level);
}

// --- Subscribe to all engine events → redraw ---
engine.on((_event) => {
  redraw();
});

// --- Keyboard handler (app owns DOM, engine never touches it — Req 6.1) ---
window.addEventListener("keydown", (e: KeyboardEvent) => {
  const action = mapKeyToAction(e.key);
  if (action) {
    e.preventDefault();
    engine.dispatch(action);
  }
});

// --- Initial draw ---
redraw();
