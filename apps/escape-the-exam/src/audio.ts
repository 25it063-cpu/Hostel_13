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
/** What the current screen wants to hear. "intro" shares the menu file (no separate asset). */
export type DesiredTrack = "menu" | "intro" | "ingame" | "chase";
let desired: DesiredTrack = "menu";
/** Set by every screen or scene change. Safe to call before the first user gesture. */
export function setDesiredTrack(t: DesiredTrack): void {
  desired = t;
}
export function getDesiredTrack(): DesiredTrack {
  return desired;
}
/** Music context for a desired track. Pure. */
export function contextFor(d: DesiredTrack, chased = false): MusicContext {
  return { mode: d === "menu" ? "title" : d === "intro" ? "intro" : "playing", chased: d === "chase" || (d === "ingame" && chased) };
}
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
let initialised = false;
/**
 * Single shared music manager (never recreated). Keeps the desired track; on the first
 * pointerdown, keydown or touchstart it resumes the AudioContext and starts it. If play() is
 * rejected, the desired track is kept and the next gesture retries. M toggles mute.
 * Missing files stay silent. Never throws.
 */
export function initAudio(announce: (text: string) => void, isChased: () => boolean = () => false): void {
  if (initialised) return;
  initialised = true;
  const tracks: Partial<Record<TrackName, HTMLAudioElement>> = {};
  const gains: Record<TrackName, number> = { menu: 0, ingame: 0, chase: 0 };
  let created = false;
  let blocked = false; // play() was rejected; wait for the next gesture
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
  function tryPlay(a: HTMLAudioElement): void {
    let p: Promise<void> | undefined;
    try {
      p = a.play();
    } catch {
      return;
    }
    p?.catch((err: unknown) => {
      if (a.error) return; // missing file: stay silent
      if (!blocked) console.warn("[audio] playback blocked, will retry on the next user gesture:", err);
      blocked = true;
    });
  }
  function tick(): void {
    try {
      const target = trackTargets(contextFor(desired, isChased()));
      const step = TICK_MS / 1000 / FADE_SECONDS;
      for (const n of Object.keys(tracks) as TrackName[]) {
        gains[n] = stepGain(gains[n], target[n], step);
        const a = tracks[n];
        if (!a) continue;
        if (gains[n] > 0 && a.paused && !a.error && !blocked) tryPlay(a);
        else if (gains[n] === 0 && !a.paused) a.pause();
      }
      applyVolumes(getSettings());
    } catch {
      // ignore
    }
  }
  function create(): void {
    created = true;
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
    setInterval(tick, TICK_MS);
  }
  /** Runs inside a real user gesture. */
  function onGesture(): void {
    try {
      unlockSfx(); // creates/resumes the AudioContext
      if (!created) create();
      apply(getSettings());
      blocked = false;
      // Snap the desired track in at once so play() is called synchronously in the gesture.
      const target = trackTargets(contextFor(desired, isChased()));
      for (const n of Object.keys(tracks) as TrackName[]) {
        if (target[n] > 0 && gains[n] === 0) gains[n] = Math.max(gains[n], 0.01);
      }
      tick();
    } catch {
      // ignore
    }
  }
  for (const ev of ["pointerdown", "touchstart"]) window.addEventListener(ev, onGesture, { passive: true });
  window.addEventListener("keydown", (e: KeyboardEvent) => {
    onGesture();
    if (e.key === "m" || e.key === "M") {
      const muted = toggleMuted(getSettings().muted);
      updateSettings({ muted });
      announce(muted ? "Sound off" : "Sound on");
    }
  });
}