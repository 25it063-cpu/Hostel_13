const COLS = 12;
const ROWS = 8;
const CELL = 64;

const CANVAS_WIDTH = COLS * CELL; // 768
const CANVAS_HEIGHT = ROWS * CELL; // 512

const GRID_COLOR = "#00f0ff";
const BACKGROUND_COLOR = "#07060d";

const canvas = document.getElementById("game") as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error("Canvas element #game not found.");
}

canvas.width = CANVAS_WIDTH;
canvas.height = CANVAS_HEIGHT;

const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("2D context unavailable.");
}

// Background
ctx.fillStyle = BACKGROUND_COLOR;
ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

// Grid lines
ctx.strokeStyle = GRID_COLOR;
ctx.lineWidth = 1;

for (let c = 0; c <= COLS; c++) {
  const x = c * CELL + 0.5;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, CANVAS_HEIGHT);
  ctx.stroke();
}

for (let r = 0; r <= ROWS; r++) {
  const y = r * CELL + 0.5;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(CANVAS_WIDTH, y);
  ctx.stroke();
}
