// audio.ts — looping ambient music plus the mute switch shared with the procedural sfx.
// Volumes and mute come from settings.ts. App-side only; never part of GameState.
import { setSfxMuted, setSfxVolume, unlockSfx } from "./sfx.js";
import { getSettings, onSettingsChange, updateSettings, type Settings } from "./settings.js";

/** Pure mute toggle. */
export function toggleMuted(muted: boolean): boolean {
  return !muted;
}

const MUSIC_GAIN = 0.5; // music slider 1.0 → this element volume
const FADE_SECONDS = 1.5;
const TICK_MS = 100;

export type TrackName = "menu" | "ingame" | "chase";
export interface MusicContext {
  mode: "title" | "intro" | "playing";
  chased: boolean;
}
/** Target gain (0..1) per track for the current game context. Pure. */
export function trackTargets(c: MusicContext): Record<TrackName, number> {
  if (c.mode !== "playing") return { menu: 1, ingame: 0, chase: 0 };
  return { menu: 0, ingame: 1, chase: c.chased ? 1 : 0 };
}
/** Move a gain toward its target by at most `step`. Pure. */
export function stepGain(current: number, target: number, step: number): number {
  if (current < target) return Math.min(target, current + step);
  return Math.max(target, current - step);
}
const FILES: Record<TrackName, string> = {
  menu: "/audio/menu.mp3",
  ingame: "/audio/ingame.mp3",
  chase: "/audio/chase.mp3",
};
/**
 * Wire music to the window: starts on the first click (autoplay policy), crossfades between
 * menu / ingame / chase tracks, M toggles mute and announces via `announce`. Missing files
 * stay silent. Never throws.
 */
export function initAudio(announce: (text: string) => void, getContext: () => MusicContext): void {
  const tracks: Partial<Record<TrackName, HTMLAudioElement>> = {};
  const gains: Record<TrackName, number> = { menu: 0, ingame: 0, chase: 0 };
  let started = false;
  function apply(s: Settings): void {
    try {
      setSfxVolume(s.sound);
      setSfxMuted(s.muted);
      applyVolumes(s);
    } catch {
      // Audio is optional.
    }
  }
  function applyVolumes(s: Settings): void {
    for (const n of Object.keys(tracks) as TrackName[]) {
      const a = tracks[n];
      if (!a) continue;
      a.volume = Math.min(1, Math.max(0, gains[n] * s.music * MUSIC_GAIN));
      a.muted = s.muted;
    }
  }
  onSettingsChange(apply);
  function tick(): void {
    try {
      const target = trackTargets(getContext());
      const step = TICK_MS / 1000 / FADE_SECONDS;
      for (const n of Object.keys(tracks) as TrackName[]) {
        gains[n] = stepGain(gains[n], target[n], step);
        const a = tracks[n];
        if (!a) continue;
        if (gains[n] > 0 && a.paused && !a.error) void a.play()?.catch(() => {});
        else if (gains[n] === 0 && !a.paused) a.pause();
      }
      applyVolumes(getSettings());
    } catch {
      // ignore
    }
  }
  function start(): void {
    started = true;
    for (const n of Object.keys(FILES) as TrackName[]) {
      try {
        const a = new Audio(FILES[n]);
        a.loop = true;
        a.volume = 0;
        a.addEventListener("error", () => {}); // missing file: stay silent
        tracks[n] = a;
      } catch {
        // ignore
      }
    }
    apply(getSettings());
    setInterval(tick, TICK_MS);
    tick();
  }
  function unlock(): void {
    try {
      unlockSfx();
      apply(getSettings());
      if (!started) start();
    } catch {
      // ignore
    }
  }
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", (e: KeyboardEvent) => {
    if (started) unlockSfx();
    if (e.key === "m" || e.key === "M") {
      const muted = toggleMuted(getSettings().muted);
      updateSettings({ muted });
      announce(muted ? "Sound off" : "Sound on");
    }
  });
}