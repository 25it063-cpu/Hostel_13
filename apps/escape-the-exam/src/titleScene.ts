// titleScene.ts — the animated night-school backdrop and chalk logo, all drawn in code.

/** Deterministic pseudo-random in [0,1) from an integer seed. */
export function rand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Lamp brightness 0..1 at time t: steady, with short stutters and rare dips. */
export function lampFlicker(t: number): number {
  const stutter = Math.sin(t * 41) * Math.sin(t * 23.3) > 0.93 ? 0.35 : 1;
  const dip = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
  return stutter * dip;
}

const DUST = Array.from({ length: 70 }, (_, i) => ({
  x: rand(i + 1),
  y: rand(i + 101),
  r: 0.6 + rand(i + 201) * 1.8,
  sp: 0.004 + rand(i + 301) * 0.012,
  ph: rand(i + 401) * 6.28,
}));

let logoCanvas: HTMLCanvasElement | null = null;

/** Pre-render the chalk logo (rough, speckled strokes) to an offscreen canvas. */
export function renderLogo(w: number, h: number): void {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(h * 0.4);
  const g = c.getContext("2d");
  if (!g) return;
  const size = Math.min(w * 0.13, h * 0.17);
  g.textAlign = "center";
  g.textBaseline = "middle";
  const font = (px: number): string =>
    `bold ${px}px "Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive`;
  const lines: [string, number, number][] = [
    ["ESCAPE THE", size * 0.62, c.height * 0.3],
    ["EXAM", size * 1.25, c.height * 0.68],
  ];
  for (const [text, px, y] of lines) {
    g.font = font(px);
    for (let pass = 0; pass < 4; pass++) {
      const jx = (rand(pass * 7 + px) - 0.5) * px * 0.03;
      const jy = (rand(pass * 13 + px) - 0.5) * px * 0.03;
      g.fillStyle = `rgba(244,240,228,${pass === 0 ? 0.55 : 0.28})`;
      g.shadowColor = "rgba(255,255,240,0.5)";
      g.shadowBlur = pass === 0 ? px * 0.12 : 0;
      g.fillText(text, w / 2 + jx, y + jy);
    }
    g.shadowBlur = 0;
    g.lineWidth = Math.max(1, px * 0.02);
    g.strokeStyle = "rgba(255,255,250,0.35)";
    g.setLineDash([px * 0.18, px * 0.05, px * 0.07, px * 0.04]);
    g.strokeText(text, w / 2, y);
    g.setLineDash([]);
  }
  // Chalk grain: knock out specks.
  g.globalCompositeOperation = "destination-out";
  const specks = Math.round((w * c.height) / 90);
  for (let i = 0; i < specks; i++) {
    g.fillStyle = `rgba(0,0,0,${0.3 + rand(i + 9000) * 0.6})`;
    g.fillRect(rand(i) * w, rand(i + 5000) * c.height, 1 + rand(i + 7000) * 2, 1 + rand(i + 8000) * 2);
  }
  g.globalCompositeOperation = "source-over";
  logoCanvas = c;
}

export function drawTitleScene(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  reduced: boolean,
  showLogo: boolean
): void {
  const flick = reduced ? 1 : lampFlicker(t);
  const floorY = h * 0.72;

  // Back wall and floor
  const wall = g.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, "#070a14");
  wall.addColorStop(1, "#111a2c");
  g.fillStyle = wall;
  g.fillRect(0, 0, w, floorY);
  const floor = g.createLinearGradient(0, floorY, 0, h);
  floor.addColorStop(0, "#0c0f18");
  floor.addColorStop(1, "#05060a");
  g.fillStyle = floor;
  g.fillRect(0, floorY, w, h - floorY);

  // Moonlit windows + light shafts
  const count = w > 900 ? 4 : 3;
  const ww = w * (w > 900 ? 0.12 : 0.18);
  const wh = floorY * 0.5;
  const wy = floorY * 0.14;
  for (let i = 0; i < count; i++) {
    const cx = (w * (i + 0.5)) / count;
    const x = cx - ww / 2;
    const sky = g.createLinearGradient(0, wy, 0, wy + wh);
    sky.addColorStop(0, "#1a2a52");
    sky.addColorStop(1, "#2c4373");
    g.fillStyle = sky;
    g.fillRect(x, wy, ww, wh);
    for (let s = 0; s < 8; s++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(t * 1.3 + s + i))})`;
      g.fillRect(x + rand(i * 10 + s) * ww, wy + rand(i * 10 + s + 50) * wh * 0.6, 1.5, 1.5);
    }
    if (i === 1) {
      g.fillStyle = "#f3f0d8";
      g.shadowColor = "#cfd9ff";
      g.shadowBlur = ww * 0.35;
      g.beginPath();
      g.arc(cx + ww * 0.12, wy + wh * 0.3, ww * 0.16, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
    }
    g.strokeStyle = "#05070d";
    g.lineWidth = Math.max(3, ww * 0.045);
    g.strokeRect(x, wy, ww, wh);
    g.beginPath();
    g.moveTo(cx, wy);
    g.lineTo(cx, wy + wh);
    g.moveTo(x, wy + wh * 0.45);
    g.lineTo(x + ww, wy + wh * 0.45);
    g.stroke();

    // Shaft of moonlight slanting onto the floor
    const sway = reduced ? 0 : Math.sin(t * 0.4 + i) * 3;
    const shaft = g.createLinearGradient(0, wy + wh, 0, h);
    shaft.addColorStop(0, "rgba(170,195,255,0.16)");
    shaft.addColorStop(1, "rgba(170,195,255,0.02)");
    g.fillStyle = shaft;
    g.beginPath();
    g.moveTo(x, wy + wh);
    g.lineTo(x + ww, wy + wh);
    g.lineTo(x + ww + w * 0.1 + sway, h);
    g.lineTo(x - w * 0.02 + sway, h);
    g.closePath();
    g.fill();
  }

  // Desk silhouettes
  g.fillStyle = "#04050a";
  for (let row = 0; row < 3; row++) {
    const y = floorY + (h - floorY) * (0.1 + row * 0.3);
    const dw = w * (0.07 + row * 0.03);
    const dh = dw * 0.35;
    for (let x = w * 0.06; x < w; x += dw * 1.9) {
      g.fillRect(x, y, dw, dh);
      g.fillRect(x + dw * 0.1, y + dh, dw * 0.08, dh * 1.2);
      g.fillRect(x + dw * 0.82, y + dh, dw * 0.08, dh * 1.2);
    }
  }

  // Flickering ceiling lamp
  const lx = w / 2;
  const lamp = g.createRadialGradient(lx, 0, 0, lx, 0, h * 0.75);
  lamp.addColorStop(0, `rgba(190,255,220,${0.2 * flick})`);
  lamp.addColorStop(1, "rgba(190,255,220,0)");
  g.fillStyle = lamp;
  g.fillRect(0, 0, w, h);
  g.fillStyle = `rgba(210,255,230,${0.25 + 0.7 * flick})`;
  g.fillRect(lx - w * 0.07, 0, w * 0.14, Math.max(4, h * 0.012));

  // Drifting dust
  for (const d of DUST) {
    const x = (((d.x + (reduced ? 0 : t * d.sp)) % 1) + 1) % 1;
    const y = (((d.y + (reduced ? 0 : t * d.sp * 0.6)) % 1) + 1) % 1;
    const a = 0.15 + 0.35 * Math.abs(Math.sin(t * 0.8 + d.ph));
    g.fillStyle = `rgba(215,225,255,${a})`;
    g.beginPath();
    g.arc(x * w, y * h, d.r, 0, Math.PI * 2);
    g.fill();
  }

  // Dim when the lamp stutters, then vignette
  g.fillStyle = `rgba(0,0,8,${(1 - flick) * 0.3})`;
  g.fillRect(0, 0, w, h);
  const vig = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.95);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.7)");
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);

  if (showLogo && logoCanvas) {
    g.globalAlpha = 0.85 + 0.15 * flick;
    g.drawImage(logoCanvas, 0, h * 0.04);
    g.globalAlpha = 1;
  }
}
