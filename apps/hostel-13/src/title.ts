// title.ts — neon title screen: code-drawn hostel scene, logo, PLAY / RESUME / CREDITS.
// Pure DOM + canvas; knows nothing about the engine. main.ts supplies the hooks.
export type TitleItem = "PLAY" | "RESUME" | "CREDITS" | "SETTINGS" | "WANNA KNOW THE DEVELOPER?";

/** Menu entries; RESUME only when a save exists. */
export function titleMenu(hasSave: boolean): TitleItem[] {
  const tail: TitleItem[] = ["CREDITS", "SETTINGS", "WANNA KNOW THE DEVELOPER?"];
  return hasSave ? ["PLAY", "RESUME", ...tail] : ["PLAY", ...tail];
}

/** Clamped selection movement for Up/Down/W/S; null for other keys. */
export function moveSelection(selected: number, count: number, key: string): number | null {
  if (key === "ArrowUp" || key === "w" || key === "W") return Math.max(0, selected - 1);
  if (key === "ArrowDown" || key === "s" || key === "S") return Math.min(count - 1, selected + 1);
  return null;
}

/** Flicker brightness 0.25..1: mostly steady with occasional dropouts. */
export function flicker(timeMs: number, seed = 0): number {
  const t = timeMs / 1000 + seed * 7.13;
  const wave = Math.sin(t * 23) * Math.sin(t * 7.3 + 1.7);
  return wave > 0.82 ? 0.25 : 0.85 + 0.15 * Math.sin(t * 3);
}

export interface TitleHooks {
  hasSave(): boolean;
  onPlay(): void;
  onResume(): void;
  onCredits(): void;
  onDeveloper(): void; // LinkedIn
  onRepo(): void;
  onEscapeTheExam(): void;
  isMuted(): boolean;
  toggleMute(): void;
}
export interface TitleController {
  show(): void;
  hide(): void;
  isOpen(): boolean;
}

const C = { bg: "#07060d", cyan: "#00f0ff", purple: "#9b5de5", pink: "#ff3cac", text: "#e8faff", panel: "#11101c" };

const CREDITS = [
  "HOSTEL 13: CHECKOUT IS NOT AN OPTION",
  "A Kiro-built puzzle game on the Wraith engine",
  "Warden Byte: reluctantly employed",
  "Thank you for staying. Please never return.",
];

/** Buttons shown under "WANNA KNOW THE DEVELOPER?". */
export const DEVELOPER_ITEMS = ["LINKEDIN", "STAR MY REPO", "ENJOY MY OTHER GAMES: ESCAPE THE EXAM", "BACK"];

interface Particle { x: number; y: number; vx: number; vy: number; r: number; hue: string }

export function createTitle(hooks: TitleHooks): TitleController {
  const root = document.getElementById("title-root")!;
  const canvas = document.getElementById("title-canvas") as HTMLCanvasElement;
  const menuEl = document.getElementById("title-menu")!;
  const creditsEl = document.getElementById("title-credits")!;
  const ctx = canvas.getContext("2d")!;
  const reduced =
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let open = false;
  let inCredits = false;
  let selected = 0;
  let items: string[] = [];
  let settingsOpen = false;
  let developerOpen = false;
  let raf = 0;
  const colors = [C.cyan, C.purple, C.pink];
  const particles: Particle[] = Array.from({ length: 60 }, (_, i) => ({
    x: Math.random(), y: Math.random(),
    vx: (Math.random() - 0.5) * 0.01, vy: -0.008 - Math.random() * 0.02,
    r: 0.8 + Math.random() * 1.8, hue: colors[i % 3],
  }));

  function buildMenu(): void {
    items = developerOpen
      ? DEVELOPER_ITEMS
      : settingsOpen ? [`MUSIC: ${hooks.isMuted() ? "OFF" : "ON"}`, "BACK"] : titleMenu(hooks.hasSave());
    selected = Math.min(selected, items.length - 1);
    menuEl.innerHTML = "";
    items.forEach((item, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = item;
      b.className = i === selected ? "selected" : "";
      b.addEventListener("click", () => choose(item));
      b.addEventListener("mouseenter", () => { selected = i; paintMenu(); });
      menuEl.appendChild(b);
    });
  }
  function paintMenu(): void {
    Array.from(menuEl.children).forEach((el, i) => el.classList.toggle("selected", i === selected));
  }
  function setCredits(on: boolean): void {
    inCredits = on;
    creditsEl.classList.toggle("hidden", !on);
    menuEl.classList.toggle("hidden", on);
  }
  function choose(item: string): void {
    if (developerOpen) {
      if (item === "LINKEDIN") hooks.onDeveloper();
      else if (item === "STAR MY REPO") hooks.onRepo();
      else if (item === DEVELOPER_ITEMS[2]) hooks.onEscapeTheExam();
      else { developerOpen = false; selected = 0; buildMenu(); }
      return;
    }
    if (settingsOpen) {
      if (item === "BACK") { settingsOpen = false; selected = 0; }
      else hooks.toggleMute();
      buildMenu();
      return;
    }
    if (item === "PLAY") hooks.onPlay();
    else if (item === "RESUME") hooks.onResume();
    else if (item === "CREDITS") hooks.onCredits();
    else if (item === "SETTINGS") { settingsOpen = true; selected = 0; buildMenu(); }
    else { developerOpen = true; selected = 0; buildMenu(); }
  }
  function onKey(e: KeyboardEvent): void {
    if (!open) return;
    if (inCredits) {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { e.preventDefault(); setCredits(false); }
      return;
    }
    if (e.key === "Escape" && (developerOpen || settingsOpen)) {
      e.preventDefault();
      developerOpen = false; settingsOpen = false; selected = 0; buildMenu();
      return;
    }
    const next = moveSelection(selected, items.length, e.key);
    if (next !== null) { e.preventDefault(); selected = next; paintMenu(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(items[selected]); }
  }
  window.addEventListener("keydown", onKey);

  function resize(): void {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  window.addEventListener("resize", resize);

  function glowRect(x: number, y: number, w: number, h: number, color: string, blur: number, alpha = 1): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function draw(now: number): void {
    const dpr = canvas.width / window.innerWidth;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = window.innerWidth, H = window.innerHeight;
    const motion = reduced ? 0 : 1;
    const t = now * motion;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, C.bg); sky.addColorStop(0.7, "#1a0f2e"); sky.addColorStop(1, "#2a1245");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    // Moon glow
    const mg = ctx.createRadialGradient(W * 0.8, H * 0.18, 0, W * 0.8, H * 0.18, H * 0.25);
    mg.addColorStop(0, "rgba(155,93,229,0.35)"); mg.addColorStop(1, "rgba(155,93,229,0)");
    ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);

    // Building
    const bw = Math.min(W * 0.5, H * 0.9), bh = H * 0.5;
    const bx = (W - bw) / 2, by = H * 0.9 - bh;
    ctx.fillStyle = "#0d0a18"; ctx.fillRect(bx, by, bw, bh);
    glowRect(bx, by, bw, bh, C.purple, 14, 0.8);
    // Roof ledge
    glowRect(bx - 8, by - 10, bw + 16, 10, C.cyan, 10, 0.7);
    // Windows
    const cols = 5, rows = 3;
    const ww = bw / (cols * 2 + 1), wh = bh / (rows * 2.6);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = bx + ww * (1 + c * 2), wy = by + wh * (1.2 + r * 2.1);
        const seed = r * cols + c;
        const lit = (seed * 37) % 5 !== 0;
        const f = lit ? flicker(t + seed * 400, seed) : 0.12;
        const col = seed % 3 === 0 ? C.pink : seed % 3 === 1 ? C.cyan : C.purple;
        ctx.save();
        ctx.globalAlpha = 0.18 * f; ctx.fillStyle = col; ctx.fillRect(wx, wy, ww, wh);
        ctx.restore();
        glowRect(wx, wy, ww, wh, col, 8, f);
      }
    }
    // Door
    const dw = ww * 1.6, dh = wh * 1.6;
    glowRect(bx + bw / 2 - dw / 2, by + bh - dh, dw, dh, C.cyan, 12, 0.9);

    // Flickering sign
    const sf = flicker(t, 3);
    const fs = Math.max(14, Math.min(bw * 0.09, 34));
    ctx.save();
    ctx.font = `bold ${fs}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.globalAlpha = sf;
    ctx.shadowColor = C.pink; ctx.shadowBlur = 24 * sf;
    ctx.fillStyle = C.pink;
    ctx.fillText("HOSTEL 13", W / 2, by - fs * 1.6);
    ctx.globalAlpha = flicker(t, 9);
    ctx.shadowColor = C.cyan; ctx.fillStyle = C.cyan;
    ctx.font = `${fs * 0.5}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText("NO VACANCY", W / 2, by - fs * 0.6);
    ctx.restore();

    // Ground reflection glow
    const gg = ctx.createLinearGradient(0, H * 0.9, 0, H);
    gg.addColorStop(0, "rgba(0,240,255,0.25)"); gg.addColorStop(1, "rgba(0,240,255,0)");
    ctx.fillStyle = gg; ctx.fillRect(0, H * 0.9, W, H * 0.1);

    // Drifting particles
    for (const p of particles) {
      if (motion) {
        p.x += p.vx * 0.016; p.y += p.vy * 0.016;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        if (p.x < -0.02) p.x = 1.02; else if (p.x > 1.02) p.x = -0.02;
      }
      ctx.save();
      ctx.globalAlpha = 0.6; ctx.shadowColor = p.hue; ctx.shadowBlur = 8; ctx.fillStyle = p.hue;
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  function loop(now: number): void {
    if (!open) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  creditsEl.innerHTML = CREDITS.map((l) => `<p>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("") +
    '<span class="hint">Enter / Esc to go back</span>';

  return {
    show(): void {
      open = true;
      selected = 0;
      settingsOpen = false;
      developerOpen = false;
      setCredits(false);
      buildMenu();
      root.classList.remove("hidden");
      resize();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    },
    hide(): void {
      open = false;
      cancelAnimationFrame(raf);
      root.classList.add("hidden");
    },
    isOpen: () => open,
  };
}
