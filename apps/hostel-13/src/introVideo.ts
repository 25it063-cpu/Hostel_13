// introVideo.ts — full-screen intro cutscene (public/video/intro.mp4) with typed captions.
// Resolves "played" | "skipped" | "failed"; on "failed" the caller falls back to the
// code-drawn intro (the engine's intro dialog).
export const CAPTION_TIMES = [0.3, 3.3, 6.6] as const;
export const TYPE_CPS = 40;

export interface CaptionView {
  index: number; // -1 = nothing yet
  text: string; // typed-so-far text
}

/** Caption to show at video time `t` seconds: the latest line whose start time has passed, typed out. */
export function captionAt(t: number, lines: readonly string[], times: readonly number[] = CAPTION_TIMES): CaptionView {
  let index = -1;
  for (let i = 0; i < lines.length && i < times.length; i++) if (t >= times[i]) index = i;
  if (index < 0) return { index, text: "" };
  const chars = Math.floor((t - times[index]) * TYPE_CPS);
  return { index, text: lines[index].slice(0, Math.max(0, chars)) };
}

export function isSkipKey(key: string): boolean {
  return key === " " || key === "Spacebar" || key === "Escape";
}

export type IntroResult = "played" | "skipped" | "failed";

export function playIntroVideo(lines: readonly string[], onDuck: (on: boolean) => void): Promise<IntroResult> {
  const root = document.getElementById("intro")!;
  const video = document.getElementById("intro-video") as HTMLVideoElement;
  const caption = document.getElementById("intro-caption")!;
  return new Promise<IntroResult>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let raf = 0;
    const finish = (r: IntroResult): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
      video.pause();
      onDuck(false);
      resolve(r);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (!isSkipKey(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      finish("skipped");
    };
    window.addEventListener("keydown", onKey, true);
    const tick = (): void => {
      if (done) return;
      const c = captionAt(video.currentTime, lines);
      caption.textContent = c.text;
      raf = requestAnimationFrame(tick);
    };
    try {
      onDuck(true);
      caption.textContent = "";
      video.muted = false;
      video.playsInline = true;
      video.preload = "auto";
      video.addEventListener("error", () => finish("failed"));
      video.addEventListener("ended", () => finish("played"));
      video.addEventListener("playing", () => {
        clearTimeout(timer);
        raf = requestAnimationFrame(tick);
      });
      // Never hang on a stalled load.
      timer = setTimeout(() => finish("failed"), 6000);
      video.src = "/video/intro.mp4";
      root.classList.remove("hidden");
      const p = video.play();
      if (p) p.catch(() => {
        // Autoplay with sound blocked: retry muted before giving up.
        video.muted = true;
        const q = video.play();
        if (q) q.catch(() => finish("failed"));
      });
    } catch {
      finish("failed");
    }
  });
}
