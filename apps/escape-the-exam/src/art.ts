// art.ts — characters, props and item icons drawn in code (outlines, soft shading, animation).
// Pure canvas drawing. Characters are drawn with the origin at their feet; props in tile space.

import { SQUASH } from "./projection.js";
import { drawBlock } from "./scene.js";

const OUT = "#0b0e18";
const TAU = Math.PI * 2;

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

function vgrad(g: CanvasRenderingContext2D, y0: number, y1: number, c0: string, c1: string): CanvasGradient {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, c0);
  gr.addColorStop(1, c1);
  return gr;
}

function hgrad(g: CanvasRenderingContext2D, x0: number, x1: number, c0: string, c1: string): CanvasGradient {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  gr.addColorStop(0, c0);
  gr.addColorStop(1, c1);
  return gr;
}

/** Fill the current path, then outline it. */
function fillOutline(g: CanvasRenderingContext2D, fill: string | CanvasGradient, lw = 2.2): void {
  g.fillStyle = fill;
  g.fill();
  g.lineJoin = "round";
  g.lineWidth = lw;
  g.strokeStyle = OUT;
  g.stroke();
}

function limb(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string): void {
  g.lineCap = "round";
  g.strokeStyle = OUT;
  g.lineWidth = w + 3.5;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}

function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------------------

export interface PlayerArt {
  x: number;
  feetY: number;
  /** 0..1 walking intensity. */
  k: number;
  phase: number;
  facing: string;
  /** Flashlight beam angle on the floor plane (radians). */
  aim: number;
  lightOn: boolean;
  /** Horizontal velocity as a fraction of max speed (-1..1). */
  vx: number;
  now: number;
  motion: boolean;
}

const SKIN = "#f2c9a6";
const SKIN_D = "#d9a47f";
const HAIR = "#4b2b1f";
const HAIR_L = "#7a4a33";
const BLAZER = "#2a3a68";
const BLAZER_D = "#18223f";
const SKIRT = "#3b3f58";
const SOCK = "#ecebf4";
const SHOE = "#1b1a24";
const TIE = "#d6323c";
const PACK = "#c8512f";
const PACK_D = "#8e3419";

function ponytail(g: CanvasRenderingContext2D, ax: number, ay: number, ang: number, flick: number): void {
  g.save();
  g.translate(ax, ay);
  g.rotate(ang);
  g.beginPath();
  g.moveTo(-4, 0);
  g.bezierCurveTo(-11, 10, -10 + flick, 24, -4 + flick * 1.6, 36);
  g.lineTo(-1 + flick, 28); // messy split tip
  g.lineTo(2 + flick * 1.4, 39);
  g.bezierCurveTo(10 + flick, 26, 11, 10, 4, 0);
  g.closePath();
  fillOutline(g, hgrad(g, -10, 10, HAIR_L, HAIR));
  g.strokeStyle = "rgba(255,210,170,0.22)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-2, 5);
  g.quadraticCurveTo(-4 + flick, 18, -1 + flick, 28);
  g.stroke();
  // hair tie
  g.fillStyle = "#ff5d9e";
  rr(g, -5, -2, 10, 5, 2);
  g.fill();
  g.stroke();
  g.restore();
}

function eye(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.fillStyle = "#1b1424";
  g.beginPath();
  g.ellipse(x, y, 2.6, 3.4, 0, 0, TAU);
  g.fill();
  g.fillStyle = "#fff";
  circle(g, x + 0.8, y - 1.2, 1);
  g.fill();
}

function torch(
  g: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  dx: number,
  dy: number,
  on: boolean
): void {
  const bx = hx + dx * 9;
  const by = hy + dy * 9;
  const tx = hx + dx * 17;
  const ty = hy + dy * 17;
  limb(g, hx - dx * 3, hy - dy * 3, bx, by, 6, "#59627a");
  limb(g, bx, by, tx, ty, 9, "#aab2c4");
  g.fillStyle = on ? "#fff7c8" : "#3a3f50";
  circle(g, tx + dx * 1.5, ty + dy * 1.5, 3.6);
  g.fill();
  if (on) glow(g, tx + dx * 3, ty + dy * 3, 20, "255,236,170", 0.7);
  // gripping hand
  g.fillStyle = SKIN;
  circle(g, hx, hy, 4.6);
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = OUT;
  g.stroke();
}

function legSide(g: CanvasRenderingContext2D, hipX: number, fx: number, fy: number, dark: boolean): void {
  const kx = hipX + fx * 0.5;
  limb(g, hipX, -36, fx, fy - 12, 8.5, dark ? SKIN_D : SKIN);
  limb(g, kx, -24, fx, fy - 4, 8.5, SOCK);
  g.fillStyle = SHOE;
  g.beginPath();
  g.ellipse(fx + 3, fy - 1.5, 7, 4, 0, 0, TAU);
  g.fill();
  g.lineWidth = 1.8;
  g.strokeStyle = OUT;
  g.stroke();
}

function legFront(g: CanvasRenderingContext2D, x: number, lift: number): void {
  limb(g, x, -36, x, -14 - lift, 8.5, SKIN);
  limb(g, x, -24 - lift * 0.5, x, -5 - lift, 8.5, SOCK);
  g.fillStyle = SHOE;
  g.beginPath();
  g.ellipse(x, -2.5 - lift, 6.5, 4, 0, 0, TAU);
  g.fill();
  g.lineWidth = 1.8;
  g.strokeStyle = OUT;
  g.stroke();
}

/** Student with front, back and side views, walk cycle, swaying ponytail and a flashlight. */
export function drawPlayerArt(g: CanvasRenderingContext2D, o: PlayerArt): void {
  const { k, phase, now, motion } = o;
  const f = o.facing;
  const side = f.includes("e") || f.includes("w");
  const view: "side" | "back" | "front" = side ? "side" : f.includes("n") ? "back" : "front";
  const flip = f.includes("w") ? -1 : 1;
  const sw = Math.sin(phase) * k;
  const idle = motion && k < 0.05 ? Math.sin(now / 600) * 0.9 : 0;
  const bob = -Math.abs(Math.sin(phase)) * 3 * k + idle;
  // Beam direction in screen space (floor plane is squashed).
  let dx = Math.cos(o.aim);
  let dy = Math.sin(o.aim) * SQUASH;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  const sway = motion ? Math.sin(now / 260) * (0.1 + 0.18 * k) : 0;
  const tailAng = sway + o.vx * 0.45 * (view === "side" ? flip : 1);
  const flick = motion ? Math.sin(now / 170 + 1) * 2 : 0;

  g.save();
  g.translate(o.x, o.feetY);
  if (view === "side") g.scale(flip, 1);
  const ldx = view === "side" ? dx * flip : dx;

  if (view === "side") {
    ponytail(g, -12, -97 + bob, tailAng + 0.15, flick);
    legSide(g, 0, sw * 11, -Math.max(0, -sw) * 5 - 2, true);
    // backpack behind the torso
    g.fillStyle = PACK;
    rr(g, -21, -70 + bob, 14, 26, 5);
    fillOutline(g, hgrad(g, -21, -7, PACK, PACK_D));
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(-20, -56 + bob);
    g.lineTo(-8, -56 + bob);
    g.stroke();
    // far arm swings opposite
    limb(g, 0, -66 + bob, -sw * 11, -44 + bob, 7, BLAZER_D);
    // skirt + blazer
    g.beginPath();
    g.moveTo(-10, -42);
    g.lineTo(11, -42);
    g.lineTo(14, -29 + bob * 0.5);
    g.lineTo(-13, -29 + bob * 0.5);
    g.closePath();
    fillOutline(g, vgrad(g, -42, -29, SKIRT, "#262a3d"));
    rr(g, -11, -72 + bob, 22, 34, 7);
    fillOutline(g, hgrad(g, -11, 11, "#3a4d84", BLAZER_D));
    g.fillStyle = "#f4f4fa";
    g.fillRect(6, -68 + bob, 5, 12);
    // loosened tie
    g.fillStyle = TIE;
    g.beginPath();
    g.moveTo(8, -63 + bob);
    g.lineTo(12, -63 + bob);
    g.lineTo(13 + sw * 1.5, -47 + bob);
    g.lineTo(9 + sw * 1.5, -44 + bob);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(-9, -70 + bob, 5, 28);
    // near arm holds the flashlight
    limb(g, 2, -66 + bob, 2 + ldx * 13, -52 + bob + dy * 7, 7.5, BLAZER);
    // head
    ctxHeadSide(g, bob);
    torch(g, 2 + ldx * 13, -52 + bob + dy * 7, ldx, dy, o.lightOn);
  } else if (view === "front") {
    ponytail(g, 14, -99 + bob, -0.35 + tailAng, flick);
    legFront(g, -7, Math.max(0, sw) * 6);
    legFront(g, 7, Math.max(0, -sw) * 6);
    // backpack edges peek out beside the torso
    g.fillStyle = PACK;
    rr(g, -21, -66 + bob, 8, 22, 4);
    fillOutline(g, PACK_D);
    rr(g, 13, -66 + bob, 8, 22, 4);
    fillOutline(g, PACK_D);
    // skirt
    g.beginPath();
    g.moveTo(-14, -42);
    g.lineTo(14, -42);
    g.lineTo(18, -28 + bob * 0.5);
    g.lineTo(-18, -28 + bob * 0.5);
    g.closePath();
    fillOutline(g, vgrad(g, -42, -28, SKIRT, "#262a3d"));
    g.strokeStyle = "rgba(0,0,0,0.25)";
    g.lineWidth = 1;
    for (const px of [-8, 0, 8]) {
      g.beginPath();
      g.moveTo(px * 0.7, -41);
      g.lineTo(px * 1.2, -29 + bob * 0.5);
      g.stroke();
    }
    // free arm swings
    limb(g, -17, -66 + bob, -19, -45 + bob + sw * 5, 7.5, BLAZER);
    g.fillStyle = SKIN;
    circle(g, -19, -42 + bob + sw * 5, 4.3);
    g.fill();
    // blazer
    rr(g, -16, -73 + bob, 32, 35, 8);
    fillOutline(g, hgrad(g, -16, 16, "#3a4d84", BLAZER_D));
    // shirt, collar and loosened tie
    g.fillStyle = "#f4f4fa";
    g.beginPath();
    g.moveTo(-6, -73 + bob);
    g.lineTo(6, -73 + bob);
    g.lineTo(2, -52 + bob);
    g.lineTo(-2, -52 + bob);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = TIE;
    g.save();
    g.translate(0, bob);
    g.rotate(0.12 + sw * 0.05);
    g.beginPath();
    g.moveTo(-3, -63);
    g.lineTo(3, -63);
    g.lineTo(4.5, -46);
    g.lineTo(0, -42);
    g.lineTo(-4.5, -46);
    g.closePath();
    g.fill();
    g.stroke();
    circle(g, 0, -64, 3.2);
    g.fillStyle = "#e84b55";
    g.fill();
    g.stroke();
    g.restore();
    // lapels, button, backpack straps
    g.strokeStyle = "rgba(0,0,0,0.4)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(-7, -72 + bob);
    g.lineTo(-3, -52 + bob);
    g.moveTo(7, -72 + bob);
    g.lineTo(3, -52 + bob);
    g.stroke();
    g.fillStyle = "#c9a640";
    circle(g, 7, -46 + bob, 1.6);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(-14, -71 + bob, 6, 30);
    // torch arm
    limb(g, 17, -66 + bob, 17 + dx * 11, -52 + bob + dy * 7, 7.5, BLAZER);
    ctxHeadFront(g, bob, now, motion);
    torch(g, 17 + dx * 11, -52 + bob + dy * 7, dx, dy, o.lightOn);
  } else {
    ponytail(g, 0, -101 + bob, tailAng, flick);
    legFront(g, -7, Math.max(0, -sw) * 6);
    legFront(g, 7, Math.max(0, sw) * 6);
    g.beginPath();
    g.moveTo(-14, -42);
    g.lineTo(14, -42);
    g.lineTo(18, -28 + bob * 0.5);
    g.lineTo(-18, -28 + bob * 0.5);
    g.closePath();
    fillOutline(g, vgrad(g, -42, -28, SKIRT, "#262a3d"));
    limb(g, -17, -66 + bob, -19, -45 + bob - sw * 5, 7.5, BLAZER);
    rr(g, -16, -73 + bob, 32, 35, 8);
    fillOutline(g, hgrad(g, -16, 16, "#3a4d84", BLAZER_D));
    // backpack
    rr(g, -13, -70 + bob, 26, 29, 6);
    fillOutline(g, hgrad(g, -13, 13, PACK, PACK_D));
    rr(g, -9, -52 + bob, 18, 8, 3);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fill();
    g.strokeStyle = "rgba(0,0,0,0.5)";
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = "#e8b43a";
    g.fillRect(-2, -62 + bob, 4, 5);
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(-11, -68 + bob, 5, 22);
    limb(g, 17, -66 + bob, 17 + dx * 11, -52 + bob + dy * 7, 7.5, BLAZER);
    // head from behind: all hair
    const hg = g.createRadialGradient(-5, -97 + bob, 2, 0, -90 + bob, 18);
    hg.addColorStop(0, HAIR_L);
    hg.addColorStop(1, HAIR);
    circle(g, 0, -90 + bob, 16.5);
    fillOutline(g, hg);
    g.strokeStyle = "rgba(255,210,170,0.2)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(-3, -92 + bob, 9, 3.6, 5.2);
    g.stroke();
    // redraw ponytail over the hair
    ponytail(g, 0, -101 + bob, tailAng, flick);
    torch(g, 17 + dx * 11, -52 + bob + dy * 7, dx, dy, o.lightOn);
  }
  g.restore();
}

function skinHead(g: CanvasRenderingContext2D, x: number, y: number): void {
  circle(g, x, y, 16);
  const gr = g.createRadialGradient(x - 5, y - 6, 2, x, y, 18);
  gr.addColorStop(0, "#ffe0c4");
  gr.addColorStop(1, SKIN);
  fillOutline(g, gr);
}

function ctxHeadSide(g: CanvasRenderingContext2D, bob: number): void {
  const y = -90 + bob;
  skinHead(g, 1, y);
  // hair cap, fringe and messy tufts
  g.beginPath();
  g.moveTo(-15, y + 3);
  g.bezierCurveTo(-18, y - 20, 12, y - 24, 16, y - 4);
  g.quadraticCurveTo(9, y - 8, 7, y - 2);
  g.quadraticCurveTo(2, y - 9, -3, y - 2);
  g.lineTo(-9, y + 7);
  g.closePath();
  fillOutline(g, hgrad(g, -16, 16, HAIR, HAIR_L));
  g.beginPath();
  g.moveTo(-4, y - 19);
  g.lineTo(-1, y - 27);
  g.lineTo(3, y - 19);
  g.closePath();
  fillOutline(g, HAIR, 1.8);
  eye(g, 8, y + 1);
  g.fillStyle = "rgba(255,120,120,0.35)";
  circle(g, 8, y + 7, 3);
  g.fill();
  g.strokeStyle = "#8a4a3a";
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(11, y + 8, 2.6, 0.3, 2.2);
  g.stroke();
}

function ctxHeadFront(g: CanvasRenderingContext2D, bob: number, now: number, motion: boolean): void {
  const y = -90 + bob;
  skinHead(g, 0, y);
  g.beginPath();
  g.moveTo(-16, y + 4);
  g.bezierCurveTo(-20, y - 22, 20, y - 22, 16, y + 4);
  g.quadraticCurveTo(13, y - 7, 8, y - 6);
  g.quadraticCurveTo(3, y - 12, -2, y - 6);
  g.quadraticCurveTo(-8, y - 12, -12, y - 3);
  g.closePath();
  fillOutline(g, hgrad(g, -16, 16, HAIR, HAIR_L));
  g.beginPath();
  g.moveTo(-3, y - 19);
  g.lineTo(1, y - 28);
  g.lineTo(5, y - 19);
  g.closePath();
  fillOutline(g, HAIR, 1.8);
  const blink = motion && Math.sin(now / 1300) > 0.985;
  for (const sx of [-6, 6]) {
    if (blink) {
      g.strokeStyle = OUT;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(sx - 2.5, y + 1);
      g.lineTo(sx + 2.5, y + 1);
      g.stroke();
    } else eye(g, sx, y + 1);
  }
  g.fillStyle = "rgba(255,120,120,0.35)";
  for (const sx of [-10, 10]) {
    circle(g, sx, y + 6, 2.8);
    g.fill();
  }
  g.strokeStyle = "#8a4a3a";
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(0, y + 7, 2.8, 0.2, Math.PI - 0.2);
  g.stroke();
}

// ---------------------------------------------------------------------------------------
// Hall monitor ghost
// ---------------------------------------------------------------------------------------

export interface MonitorArt {
  x: number;
  feetY: number;
  /** Facing direction (cos/sin of its angle). */
  fx: number;
  fy: number;
  alert: boolean;
  now: number;
  motion: boolean;
}

/** Round pale ghost with an oversized head, cap, armband, whistle and a wavy tail. */
export function drawMonitorArt(g: CanvasRenderingContext2D, o: MonitorArt): void {
  const { now, motion } = o;
  const t = motion ? now : 0;
  const bob = motion ? Math.sin(now / 420) * 3 : 0;
  const hy = -74; // head centre
  g.save();
  g.translate(o.x, o.feetY - 14 + bob);

  // body outline path: head circle + tapering wavy tail
  const body = (): void => {
    g.beginPath();
    g.arc(0, hy, 26, 0, TAU);
    g.moveTo(-23, hy + 10);
    const N = 8;
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const y = hy + 10 + u * 66;
      const half = 23 * (1 - u * 0.86);
      const c = Math.sin(t / 230 - u * 4.2) * 8 * u;
      left.push([c - half, y]);
      right.push([c + half, y]);
    }
    g.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i <= N; i++) g.lineTo(left[i][0], left[i][1]);
    for (let i = N; i >= 0; i--) g.lineTo(right[i][0], right[i][1]);
    g.closePath();
  };

  const col = o.alert ? "255,90,90" : "190,220,255";
  g.save();
  g.shadowColor = `rgba(${col},0.75)`;
  g.shadowBlur = 20;
  body();
  g.lineJoin = "round";
  g.lineWidth = 5;
  g.strokeStyle = o.alert ? "#8a4a62" : "#5d7099";
  g.stroke();
  g.restore();
  body();
  const gr = g.createLinearGradient(-20, hy - 26, 22, hy + 70);
  gr.addColorStop(0, "#fbfdff");
  gr.addColorStop(0.55, "#dbe6f7");
  gr.addColorStop(1, "rgba(172,194,230,0.9)");
  g.fillStyle = gr;
  g.fill();
  // soft shading on the lower-right
  g.save();
  body();
  g.clip();
  const sh = g.createRadialGradient(-8, hy - 8, 10, 6, hy + 10, 62);
  sh.addColorStop(0, "rgba(120,140,190,0)");
  sh.addColorStop(1, "rgba(100,120,175,0.35)");
  g.fillStyle = sh;
  g.fillRect(-40, hy - 40, 80, 130);
  g.restore();

  // stub arms; the left one wears the red armband
  for (const s of [-1, 1]) {
    const wave = motion ? Math.sin(now / 300 + s) * 2 : 0;
    g.beginPath();
    g.ellipse(s * 25, hy + 24 + wave, 6, 9, s * 0.35, 0, TAU);
    fillOutline(g, "#e4edfa", 2);
  }
  g.save();
  g.translate(-25, hy + 22);
  g.rotate(-0.35);
  g.fillStyle = "#d8262f";
  g.fillRect(-6, -2, 12, 6);
  g.strokeStyle = OUT;
  g.lineWidth = 1.4;
  g.strokeRect(-6, -2, 12, 6);
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.fillRect(-1, -2, 2, 6);
  g.restore();

  // whistle on a cord
  g.strokeStyle = "#7a6b3a";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(-9, hy + 24);
  g.quadraticCurveTo(0, hy + 36, 9, hy + 24);
  g.stroke();
  g.beginPath();
  g.ellipse(3, hy + 33, 5, 3.4, 0.3, 0, TAU);
  fillOutline(g, "#f3c63d", 1.6);
  g.fillStyle = OUT;
  circle(g, 5, hy + 33, 1.1);
  g.fill();

  // face: eyes track the facing direction
  const ex = o.fx * 4;
  const ey = o.fy * 2;
  const eyeCol = o.alert ? "#ff3b3b" : "#9ff6ff";
  for (const s of [-1, 1]) {
    const cx = s * 10 + ex;
    const cy = hy + 4 + ey;
    glow(g, cx, cy, 18, o.alert ? "255,60,60" : "120,235,255", 0.55);
    g.fillStyle = "#0e1330";
    g.beginPath();
    g.ellipse(cx, cy, 6, 8, 0, 0, TAU);
    g.fill();
    g.fillStyle = eyeCol;
    g.beginPath();
    g.ellipse(cx, cy + 0.5, 3.8, 5.6, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#fff";
    circle(g, cx - 1.2, cy - 2.2, 1.5);
    g.fill();
  }
  g.fillStyle = "rgba(255,130,150,0.35)";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(s * 18 + ex * 0.6, hy + 14, 4.5, 2.8, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "#4a5578";
  g.lineWidth = 1.6;
  g.lineCap = "round";
  g.beginPath();
  if (o.alert) {
    g.ellipse(ex * 0.6, hy + 18, 3, 3.5, 0, 0, TAU);
  } else {
    g.arc(ex * 0.6, hy + 15, 3, 0.2, Math.PI - 0.2);
  }
  g.stroke();

  // small cap, peak toward where it faces
  g.save();
  g.translate(o.fx * 3, 0);
  g.beginPath();
  g.moveTo(-17, hy - 17);
  g.bezierCurveTo(-17, hy - 36, 17, hy - 36, 17, hy - 17);
  g.closePath();
  fillOutline(g, hgrad(g, -17, 17, "#27407a", "#142348"), 2.2);
  g.beginPath();
  g.ellipse(o.fx * 11, hy - 17, 11, 3.5, 0, 0, TAU);
  fillOutline(g, "#0e1a3a", 2);
  g.fillStyle = "#f3c63d";
  circle(g, 0, hy - 27, 2.6);
  g.fill();
  g.restore();
  g.restore();
}

// ---------------------------------------------------------------------------------------
// Props (tile space: x = tile centre, baseY = front-bottom edge on the floor)
// ---------------------------------------------------------------------------------------

export interface PropCtx {
  x: number;
  baseY: number;
  cell: number;
  side: number;
  now: number;
  motion: boolean;
  id: string;
}

/** Bookshelf with colourful spines; one book glows (the bookmark book). */
export function drawBookshelf(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  const w = c * 0.88;
  const h = c * 1.1;
  drawBlock(g, x, baseY, w, c * 0.5, h, 0, 27, 42, 22, p.side);
  const x0 = x - w / 2;
  const yf = baseY - h;
  g.fillStyle = "#1a0f08";
  g.fillRect(x0 + 3, yf + 4, w - 6, h - 8);
  const rows = 3;
  const rh = (h - 10) / rows;
  const glowRow = Math.floor(hash(p.id + "r") * rows);
  let gx = 0;
  let gy = 0;
  const glowAt = Math.floor(hash(p.id + "c") * 6) + 2;
  for (let r = 0; r < rows; r++) {
    const top = yf + 5 + r * rh;
    let bx = x0 + 5;
    let i = 0;
    while (bx < x0 + w - 8) {
      const bw = 4 + hash(p.id + r + "w" + i) * 4;
      const bh = rh * (0.62 + hash(p.id + r + "h" + i) * 0.28);
      const hue = Math.floor(hash(p.id + r + "c" + i) * 360);
      const by = top + rh - 4 - bh;
      g.fillStyle = `hsl(${hue},55%,${42 + hash(p.id + i + r) * 12}%)`;
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.fillRect(bx, by, 1.2, bh);
      g.fillStyle = "rgba(0,0,0,0.3)";
      g.fillRect(bx + bw - 1, by, 1, bh);
      g.fillStyle = "rgba(255,230,160,0.7)";
      g.fillRect(bx + 1, by + bh * 0.3, bw - 2, 1.2);
      if (r === glowRow && i === glowAt) {
        gx = bx + bw / 2;
        gy = by + bh / 2;
      }
      bx += bw + 0.6;
      i++;
    }
    g.fillStyle = "#4a2d18"; // plank
    g.fillRect(x0 + 3, top + rh - 4, w - 6, 4);
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(x0 + 3, top + rh - 4, w - 6, 1);
  }
  if (gx) {
    const pulse = p.motion ? 0.65 + 0.35 * Math.sin(p.now / 420 + hash(p.id) * 6) : 0.8;
    g.fillStyle = `rgba(255,215,110,${0.85 * pulse})`;
    rr(g, gx - 3.5, gy - 11, 7, 22, 1.5);
    g.fill();
    g.fillStyle = "#d8262f"; // ribbon
    g.fillRect(gx - 0.8, gy + 8, 1.6, 8);
    glow(g, gx, gy, 26, "255,205,90", 0.75 * pulse);
  }
  g.fillStyle = "rgba(255,255,255,0.1)";
  g.fillRect(x0, yf, 2, h);
}

/** Beige CRT on a small stand: scanlines and a flickering green screen. */
export function drawTerminal(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  drawBlock(g, x, baseY, c * 0.5, c * 0.34, c * 0.28, 0, 220, 8, 22, p.side);
  const mz = c * 0.28;
  const mw = c * 0.7;
  const mh = c * 0.54;
  drawBlock(g, x, baseY, mw, c * 0.4, mh, mz, 42, 14, 66, p.side);
  const x0 = x - mw / 2;
  const yf = baseY - mz - mh;
  // bezel and screen
  const sx = x0 + 6;
  const sy = yf + 6;
  const sw = mw - 12;
  const sh = mh - 18;
  rr(g, sx - 3, sy - 3, sw + 6, sh + 6, 6);
  fillOutline(g, "#2b2a2e", 1.8);
  const fl = p.motion ? 0.82 + 0.1 * Math.sin(p.now / 70) + 0.08 * Math.sin(p.now / 23 + hash(p.id) * 9) : 0.9;
  g.save();
  rr(g, sx, sy, sw, sh, 4);
  g.clip();
  const sg = g.createRadialGradient(sx + sw / 2, sy + sh / 2, 2, sx + sw / 2, sy + sh / 2, sw * 0.75);
  sg.addColorStop(0, `rgba(90,255,150,${fl})`);
  sg.addColorStop(1, `rgba(10,80,40,${fl})`);
  g.fillStyle = sg;
  g.fillRect(sx, sy, sw, sh);
  g.fillStyle = "rgba(0,60,25,0.8)"; // text-like bars
  for (let i = 0; i < 4; i++) {
    const bw = (sw - 12) * (0.4 + hash(p.id + i) * 0.55);
    g.fillRect(sx + 6, sy + 6 + i * 7, bw, 3);
  }
  if (!p.motion || Math.floor(p.now / 500) % 2 === 0) g.fillRect(sx + 6, sy + 6 + 4 * 7, 6, 4);
  g.fillStyle = "rgba(0,0,0,0.22)"; // scanlines
  for (let yy = sy; yy < sy + sh; yy += 3) g.fillRect(sx, yy, sw, 1);
  if (p.motion) {
    const sweep = ((p.now / 40) % (sh + 20)) - 10;
    g.fillStyle = "rgba(200,255,220,0.1)";
    g.fillRect(sx, sy + sweep, sw, 7);
  }
  const gl = g.createLinearGradient(sx, sy, sx + sw, sy + sh);
  gl.addColorStop(0, "rgba(255,255,255,0.2)");
  gl.addColorStop(0.35, "rgba(255,255,255,0)");
  g.fillStyle = gl;
  g.fillRect(sx, sy, sw, sh);
  g.restore();
  // vents, LED and a front lip
  g.fillStyle = "rgba(0,0,0,0.35)";
  for (let i = 0; i < 4; i++) g.fillRect(x0 + 8 + i * 5, yf + mh - 8, 3, 1.6);
  g.fillStyle = "#35e07a";
  circle(g, x0 + mw - 10, yf + mh - 7, 1.8);
  g.fill();
  glow(g, x, yf + mh * 0.45, c * 0.7, "70,255,150", 0.12 * fl);
}

/** Free-standing noticeboard with a glowing pinned paper. */
export function drawNoteBoard(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  const z = c * 0.16;
  const w = c * 0.8;
  const h = c * 0.72;
  limbPost(g, x - w * 0.36, baseY, z);
  limbPost(g, x + w * 0.36, baseY, z);
  drawBlock(g, x, baseY, w, c * 0.1, h, z, 28, 40, 24, p.side);
  const x0 = x - w / 2;
  const yf = baseY - z - h;
  g.fillStyle = vgrad(g, yf, yf + h, "#b98a55", "#9b6f40"); // cork
  g.fillRect(x0 + 4, yf + 4, w - 8, h - 8);
  g.fillStyle = "rgba(60,30,10,0.22)";
  for (let i = 0; i < 18; i++) g.fillRect(x0 + 6 + hash(p.id + i) * (w - 12), yf + 6 + hash(p.id + "y" + i) * (h - 12), 1.6, 1.6);
  const paper = (px: number, py: number, pw: number, ph: number, rot: number, col: string, lines: boolean): void => {
    g.save();
    g.translate(px, py);
    g.rotate(rot);
    g.fillStyle = "rgba(0,0,0,0.3)";
    g.fillRect(-pw / 2 + 1.5, -ph / 2 + 2, pw, ph);
    g.fillStyle = col;
    g.fillRect(-pw / 2, -ph / 2, pw, ph);
    if (lines) {
      g.fillStyle = "rgba(40,30,20,0.45)";
      for (let i = 0; i < 4; i++) g.fillRect(-pw / 2 + 3, -ph / 2 + 5 + i * 5, pw - 6 - (i === 3 ? 8 : 0), 1.3);
    }
    g.fillStyle = "#d8262f";
    circle(g, 0, -ph / 2 + 3, 1.8);
    g.fill();
    g.restore();
  };
  paper(x0 + w * 0.22, yf + h * 0.3, 14, 16, -0.12, "#dfe6ef", false);
  paper(x0 + w * 0.8, yf + h * 0.68, 13, 15, 0.1, "#e8dfa8", false);
  const pulse = p.motion ? 0.6 + 0.4 * Math.sin(p.now / 500 + hash(p.id) * 6) : 0.8;
  glow(g, x, yf + h * 0.5, 40, "255,225,140", 0.55 * pulse);
  paper(x, yf + h * 0.5, 22, 27, 0.04, "#fff3c4", true);
}

function limbPost(g: CanvasRenderingContext2D, x: number, baseY: number, h: number): void {
  limb(g, x, baseY, x, baseY - h, 4, "#5a3a20");
}

/** Wooden door with frame and handle; the lock lamp is red while locked, green once open. */
/** Per-frame door effects: `open` 0..1 swing, lock shake offset, red/green flash opacity. */
export interface DoorFx {
  open: number;
  shakeX: number;
  red: number;
  green: number;
}

/** Iron chains across the school gate; `fall` 0 = hanging, 0..1 = dropping and fading. */
export function drawGateChains(g: CanvasRenderingContext2D, p: PropCtx, fall: number): void {
  const { x, baseY, cell: c } = p;
  const w = c * 0.86 - 12;
  const h = c * 1.2 - 8;
  g.save();
  g.globalAlpha = 1 - fall * fall;
  for (const [i, dy] of [[0, 0.3], [1, 0.62]] as const) {
    const drop = fall * fall * c * 1.1 * (1 + i * 0.3);
    const rot = fall * (i ? 0.5 : -0.4);
    g.save();
    g.translate(x, baseY - h + h * dy + drop);
    g.rotate(rot);
    const n = 7;
    for (let k = 0; k < n; k++) {
      const lx = -w / 2 - 3 + ((w + 6) * k) / (n - 1);
      const ly = (k % 2 ? 2 : -2) + Math.sin(k * 0.9 + i) * 1.5;
      g.fillStyle = "#6e6f78";
      g.strokeStyle = "#16171c";
      g.lineWidth = 1.5;
      rr(g, lx - 5.5, ly - 3, 11, 6, 3);
      g.fill();
      g.stroke();
    }
    g.restore();
  }
  // padlock
  const py = baseY - h * 0.5 + fall * fall * c * 1.4;
  g.fillStyle = "#b8942e";
  rr(g, x - 6, py, 12, 10, 2);
  g.fill();
  g.strokeStyle = "#16171c";
  g.lineWidth = 1.5;
  g.stroke();
  g.beginPath();
  g.arc(x, py, 4.5, Math.PI, 0);
  g.stroke();
  g.restore();
}

export function drawDoor(
  g: CanvasRenderingContext2D,
  p: PropCtx,
  hasLock: boolean,
  unlocked: boolean,
  fx?: DoorFx
): void {
  const { x, baseY, cell: c } = p;
  const w = c * 0.86;
  const h = c * 1.2;
  drawBlock(g, x, baseY, w, c * 0.22, h, 0, 24, 38, 20, p.side); // frame
  const iw = w - 12;
  const ih = h - 8;
  const x0 = x - iw / 2;
  const yf = baseY - ih;
  const open = fx?.open ?? 0;
  if (open > 0.01) {
    const bg = g.createLinearGradient(0, yf, 0, baseY);
    bg.addColorStop(0, "#07060d");
    bg.addColorStop(1, "#2a2232");
    g.fillStyle = bg; // dark doorway behind the swinging leaf
    g.fillRect(x0, yf, iw, ih);
  }
  g.save();
  g.translate(x0 + (fx?.shakeX ?? 0), 0);
  g.scale(1 - 0.82 * open, 1); // leaf swings about its left hinge
  g.translate(-x0, 0);
  g.fillStyle = hgrad(g, x0, x0 + iw, "#8a5a32", "#5e3a1e");
  g.fillRect(x0, yf, iw, ih);
  g.strokeStyle = "rgba(0,0,0,0.3)"; // wood grain
  g.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    g.beginPath();
    g.moveTo(x0 + (iw * i) / 6, yf);
    g.lineTo(x0 + (iw * i) / 6 + 1, baseY);
    g.stroke();
  }
  for (const [py, ph] of [[yf + 8, ih * 0.38], [yf + 14 + ih * 0.38, ih * 0.4]] as const) {
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(x0 + 7, py, iw - 14, ph);
    g.fillStyle = "rgba(255,220,170,0.18)";
    g.fillRect(x0 + 7, py + ph - 1.5, iw - 14, 1.5);
    g.fillRect(x0 + iw - 8.5, py, 1.5, ph);
  }
  g.strokeStyle = OUT;
  g.lineWidth = 2;
  g.strokeRect(x0, yf, iw, ih);
  // handle plate and knob
  const hx = x0 + iw - 11;
  const hy = yf + ih * 0.52;
  g.fillStyle = "#c9a640";
  rr(g, hx - 3.5, hy - 9, 7, 18, 3);
  g.fill();
  g.stroke();
  const kg = g.createRadialGradient(hx - 1, hy - 1, 1, hx, hy, 6);
  kg.addColorStop(0, "#fff0a8");
  kg.addColorStop(1, "#a07f20");
  circle(g, hx, hy + 2, 4.5);
  fillOutline(g, kg, 1.6);
  // lock lamp
  if (hasLock) {
    const ok = unlocked;
    const pulse = p.motion ? 0.75 + 0.25 * Math.sin(p.now / (ok ? 600 : 260)) : 1;
    const rgb = ok ? "70,255,130" : "255,60,60";
    glow(g, hx, hy - 16, 22, rgb, 0.7 * pulse);
    circle(g, hx, hy - 16, 3.2);
    g.fillStyle = ok ? "#6dff9a" : "#ff4a4a";
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.8)";
    circle(g, hx - 1, hy - 17, 1);
    g.fill();
  }
  g.restore();
  if (fx && (fx.red > 0 || fx.green > 0)) {
    const rgb = fx.red > 0 ? "255,50,50" : "70,255,130";
    glow(g, x, baseY - ih / 2, c * 0.9, rgb, 0.9 * (fx.red || fx.green));
  }
  if (!hasLock || unlocked) {
    g.fillStyle = "rgba(255,240,190,0.5)"; // light under the door
    g.fillRect(x0 + 2, baseY - 2, iw - 4, 2);
  }
}

/** The principal's desk with a glowing paper on the blotter. */
export function drawPrincipalDesk(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  drawBlock(g, x, baseY, c * 0.84, c * 0.5, c * 0.4, 0, 22, 45, 17, p.side);
  drawBlock(g, x, baseY + c * 0.04, c * 0.96, c * 0.62, c * 0.07, c * 0.4, 24, 48, 24, p.side);
  const dx = x - c * 0.38;
  // drawers with brass handles
  for (let i = 0; i < 2; i++) {
    const px = dx + i * c * 0.4;
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(px + 3, baseY - c * 0.37, c * 0.32, c * 0.3);
    g.strokeStyle = "rgba(255,210,150,0.2)";
    g.lineWidth = 1;
    g.strokeRect(px + 3, baseY - c * 0.37, c * 0.32, c * 0.3);
    g.fillStyle = "#c9a640";
    g.fillRect(px + c * 0.12, baseY - c * 0.24, c * 0.1, 3);
  }
  const top = baseY + c * 0.04 - c * 0.47 - c * 0.31 * SQUASH;
  g.fillStyle = "#16301f"; // blotter
  rr(g, x - c * 0.22, top - 1, c * 0.44, c * 0.2, 2);
  g.fill();
  const pulse = p.motion ? 0.6 + 0.4 * Math.sin(p.now / 520) : 0.8;
  glow(g, x, top + 4, 38, "255,225,140", 0.5 * pulse);
  g.save();
  g.translate(x - 3, top + 4);
  g.rotate(-0.1);
  g.fillStyle = "#fff3c4";
  g.fillRect(-9, -7, 18, 14);
  g.fillStyle = "rgba(40,30,20,0.45)";
  for (let i = 0; i < 3; i++) g.fillRect(-6, -4 + i * 4, 12 - (i === 2 ? 5 : 0), 1.2);
  g.restore();
  // pen holder
  g.fillStyle = "#222a3a";
  rr(g, x + c * 0.28, top - 6, 7, 9, 2);
  g.fill();
  g.strokeStyle = "#d8262f";
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(x + c * 0.28 + 3, top - 5);
  g.lineTo(x + c * 0.28 + 5, top - 13);
  g.stroke();
}

/** Floor lamp with a warm shade and a soft flicker. */
export function drawFloorLamp(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  const fl = p.motion ? 0.88 + 0.12 * Math.sin(p.now / 110) * Math.sin(p.now / 370) : 1;
  g.fillStyle = "#2a2430";
  g.beginPath();
  g.ellipse(x, baseY - 2, c * 0.2, c * 0.07, 0, 0, TAU);
  fillOutline(g, vgrad(g, baseY - 8, baseY + 4, "#4a4254", "#241f2a"), 2);
  limb(g, x, baseY - 4, x, baseY - c * 1.05, 3.5, "#6a5f78");
  const sy = baseY - c * 1.05;
  glow(g, x, sy + 8, c * 1.2, "255,200,120", 0.35 * fl);
  g.beginPath();
  g.moveTo(x - c * 0.14, sy - c * 0.18);
  g.lineTo(x + c * 0.14, sy - c * 0.18);
  g.lineTo(x + c * 0.24, sy + 4);
  g.lineTo(x - c * 0.24, sy + 4);
  g.closePath();
  const sg = hgrad(g, x - c * 0.24, x + c * 0.24, `rgba(255,214,140,${fl})`, `rgba(220,150,80,${fl})`);
  fillOutline(g, sg, 2);
  g.fillStyle = `rgba(255,245,200,${0.7 * fl})`;
  g.beginPath();
  g.ellipse(x, sy + 4, c * 0.2, c * 0.04, 0, 0, TAU);
  g.fill();
  const lg = g.createRadialGradient(x, sy + 4, 1, x, sy + 4, c * 0.5);
  lg.addColorStop(0, `rgba(255,230,160,${0.45 * fl})`);
  lg.addColorStop(1, "rgba(255,230,160,0)");
  g.fillStyle = lg;
  g.fillRect(x - c * 0.5, sy, c, c * 0.5);
}

// ---------------------------------------------------------------------------------------
// Item icons (world + HUD). Drawn centred on (cx, cy) within roughly `size` px.
// ---------------------------------------------------------------------------------------

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
  g.restore();
}

function drawKey(g: CanvasRenderingContext2D, size: number, now: number, spin: boolean): void {
  const u = size / 48;
  const a = spin ? now / 1400 : 0.0;
  const sx = spin ? Math.max(0.22, Math.abs(Math.cos(a))) : 1;
  const back = spin && Math.cos(a) < 0;
  g.save();
  g.scale(u * sx, u);
  const rust = g.createLinearGradient(-8, 0, 8, 0);
  rust.addColorStop(0, back ? "#6a3a1c" : "#c98a4a");
  rust.addColorStop(0.5, back ? "#8a4a22" : "#9a5a2a");
  rust.addColorStop(1, "#5a3218");
  // shaft
  g.beginPath();
  g.rect(-3, -8, 6, 36);
  fillOutline(g, rust, 2);
  // teeth
  for (const [ty, tw] of [[14, 8], [20, 11], [26, 7]] as const) {
    g.beginPath();
    g.rect(3, ty, tw, 4);
    fillOutline(g, rust, 1.8);
  }
  // collar
  g.beginPath();
  g.rect(-5.5, -7, 11, 4);
  fillOutline(g, rust, 1.8);
  // bow (ring)
  g.beginPath();
  g.arc(0, -17, 10, 0, TAU);
  g.moveTo(5.5, -17);
  g.arc(0, -17, 5.5, 0, TAU, true);
  g.fillStyle = rust;
  g.fill("evenodd");
  g.lineWidth = 2;
  g.strokeStyle = OUT;
  g.stroke();
  // rust speckles
  g.fillStyle = "rgba(70,30,10,0.55)";
  for (const [px, py] of [[-6, -20], [4, -12], [-1, 6], [1, 20], [7, 22]] as const) {
    circle(g, px, py, 1.1);
    g.fill();
  }
  // glint sweeping down the key
  const gp = spin ? (now / 900) % 3 : 0.5;
  if (gp < 1) {
    star(g, 0, -26 + gp * 52, 8 * Math.sin(gp * Math.PI) + 1, 0.95);
  }
  g.restore();
}

function drawPen(g: CanvasRenderingContext2D, size: number, now: number, motion: boolean): void {
  const u = size / 48;
  g.save();
  g.rotate(-0.8);
  g.scale(u, u);
  g.beginPath();
  g.moveTo(-4, -20);
  g.lineTo(4, -20);
  g.lineTo(4, 12);
  g.lineTo(-4, 12);
  g.closePath();
  fillOutline(g, hgrad(g, -4, 4, "#4f8bff", "#1f3f9a"), 2);
  g.fillStyle = "#e8ecf5"; // clip
  g.fillRect(3, -18, 2.4, 14);
  g.beginPath();
  g.moveTo(-4, 12);
  g.lineTo(4, 12);
  g.lineTo(0, 22);
  g.closePath();
  fillOutline(g, "#f1c14a", 1.8);
  g.fillStyle = OUT;
  circle(g, 0, 20, 1);
  g.fill();
  g.fillStyle = "#ffd84a"; // luck star
  g.fillRect(-4, -14, 8, 2);
  g.fillStyle = "rgba(255,255,255,0.3)";
  g.fillRect(-3, -19, 1.6, 30);
  if (motion) star(g, 0, -10 + (((now / 25) % 40) - 20), 5, 0.6 + 0.4 * Math.sin(now / 200));
  g.restore();
}

function drawBookmark(g: CanvasRenderingContext2D, size: number): void {
  const u = size / 48;
  g.save();
  g.scale(u, u);
  g.beginPath();
  g.moveTo(-8, -22);
  g.lineTo(8, -22);
  g.lineTo(8, 20);
  g.lineTo(0, 12);
  g.lineTo(-8, 20);
  g.closePath();
  fillOutline(g, vgrad(g, -22, 20, "#e0453f", "#9e1f2b"), 2);
  g.strokeStyle = "#f3c63d";
  g.lineWidth = 1.4;
  g.setLineDash([3, 2]);
  g.strokeRect(-5, -19, 10, 28);
  g.setLineDash([]);
  g.fillStyle = "#f3c63d";
  circle(g, 0, -8, 3);
  g.fill();
  g.strokeStyle = "#f3c63d";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -22);
  g.quadraticCurveTo(-5, -28, -8, -24);
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.25)";
  g.fillRect(-7, -21, 2, 36);
  g.restore();
}

function drawGlasses(g: CanvasRenderingContext2D, size: number, now: number, motion: boolean): void {
  const u = size / 48;
  g.save();
  g.scale(u, u);
  g.lineWidth = 3.2;
  g.strokeStyle = "#2a2230";
  for (const s of [-1, 1]) {
    circle(g, s * 11, 0, 9);
    g.fillStyle = "rgba(150,210,255,0.35)";
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.6)";
    g.beginPath();
    g.ellipse(s * 11 - 3, -3, 2, 4, 0.6, 0, TAU);
    g.fill();
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(s * 20, -2);
    g.lineTo(s * 24, 8);
    g.stroke();
    g.lineWidth = 3.2;
  }
  g.beginPath();
  g.arc(0, -3, 3, Math.PI, 0);
  g.stroke();
  if (motion) star(g, -11 + (((now / 30) % 50) - 12), -4, 4, 0.7);
  g.restore();
}

function drawGem(g: CanvasRenderingContext2D, size: number): void {
  const u = size / 48;
  g.save();
  g.scale(u, u);
  g.beginPath();
  g.moveTo(0, -16);
  g.lineTo(14, 0);
  g.lineTo(0, 16);
  g.lineTo(-14, 0);
  g.closePath();
  fillOutline(g, vgrad(g, -16, 16, "#7dffe0", "#1aa88a"), 2);
  g.restore();
}

/** Small item icon by item id. `now` animates the key (spin) and glints; pass 0 / motion=false for a still icon. */
export function drawItemIcon(
  g: CanvasRenderingContext2D,
  itemId: string,
  cx: number,
  cy: number,
  size: number,
  now: number,
  motion: boolean
): void {
  g.save();
  g.translate(cx, cy);
  g.lineCap = "round";
  g.lineJoin = "round";
  if (itemId.includes("key")) drawKey(g, size, now, motion);
  else if (itemId.includes("pen")) drawPen(g, size, now, motion);
  else if (itemId.includes("bookmark")) drawBookmark(g, size);
  else if (itemId.includes("glasses")) drawGlasses(g, size, now, motion);
  else drawGem(g, size);
  g.restore();
}

/** An item resting on a small plinth, with a soft halo. */
export function drawItemProp(g: CanvasRenderingContext2D, p: PropCtx): void {
  const { x, baseY, cell: c } = p;
  drawBlock(g, x, baseY, c * 0.42, c * 0.34, c * 0.18, 0, 215, 14, 24, p.side);
  const bob = p.motion ? Math.sin(p.now / 500 + hash(p.id) * 6) * 2.5 : 0;
  const cy = baseY - c * 0.18 - c * 0.28 + bob;
  glow(g, x, cy, c * 0.5, "255,220,150", 0.3);
  drawItemIcon(g, p.id, x, cy, c * 0.55, p.now, p.motion);
}
