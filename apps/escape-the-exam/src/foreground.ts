// foreground.ts — dark, blurred silhouettes (pillars, desk edges) at the screen edges,
// drawn in front of everything else. Rendered once per room and size, then just blitted.

const SCALE = 0.5; // the layer is blurred anyway, so half resolution is plenty
const cache = new Map<string, HTMLCanvasElement>();

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

function build(roomId: string, w: number, h: number): HTMLCanvasElement {
  const pad = 0.25 * w;
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(1.5 * w * SCALE);
  cv.height = Math.ceil(h * SCALE);
  const g = cv.getContext("2d");
  if (!g) return cv;
  g.scale(SCALE, SCALE);
  g.translate(pad, 0); // layer x = screen x + pad
  const hs = hash(roomId);
  const blurOk = "filter" in g;
  if (blurOk) g.filter = `blur(${Math.max(4, h * 0.012)}px)`;

  const body = "rgba(2,4,9,0.94)";
  const pillar = (x: number, pw: number): void => {
    const gr = g.createLinearGradient(x, 0, x + pw, 0);
    gr.addColorStop(0, body);
    gr.addColorStop(0.85, body);
    gr.addColorStop(1, "rgba(24,36,58,0.9)"); // faint cool rim on the lit edge
    g.fillStyle = gr;
    g.fillRect(x, -10, pw, h + 20);
  };
  const lw = w * (0.05 + 0.04 * ((hs & 7) / 7));
  const rw = w * (0.05 + 0.04 * (((hs >> 3) & 7) / 7));
  pillar(-0.16 * w, lw + 0.16 * w); // left, extends off-screen so parallax never exposes its edge
  g.save();
  g.translate(w + 0.16 * w, 0);
  g.scale(-1, 1);
  pillar(0, rw + 0.16 * w);
  g.restore();

  // desk edge rising from the bottom corner, side picked per room
  const left = (hs >> 6) & 1;
  const dw = w * 0.34;
  const dh = h * 0.1;
  const x0 = left ? -0.1 * w : w - dw + 0.1 * w;
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(x0, h + 10);
  g.lineTo(x0, h - dh);
  g.lineTo(x0 + dw, h - dh * 0.55);
  g.lineTo(x0 + dw, h + 10);
  g.closePath();
  g.fill();
  g.filter = "none";
  return cv;
}

/** Blit the foreground layer with a slight parallax: it moves faster than the room. */
export function drawForeground(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  cssW: number,
  cssH: number,
  camX: number,
  roomMidX: number,
  zoom: number
): void {
  const key = `${roomId}:${Math.round(cssW)}x${Math.round(cssH)}`;
  let cv = cache.get(key);
  if (!cv) {
    if (cache.size > 24) cache.clear();
    cv = build(roomId, cssW, cssH);
    cache.set(key, cv);
  }
  const shift = Math.max(-0.07 * cssW, Math.min(0.07 * cssW, -(camX - roomMidX) * zoom * 0.12));
  ctx.drawImage(cv, -0.25 * cssW + shift, 0, 1.5 * cssW, cssH);
}
