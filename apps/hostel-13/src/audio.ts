// audio.ts — looping ambient music. App-side only; never part of GameState.
export const MUSIC_VOLUME = 0.3;
export const DUCKED_VOLUME = 0.04;

/** Pure mute toggle. */
export function toggleMuted(muted: boolean): boolean {
  return !muted;
}

/** Music volume for the normal and ducked (cutscene) states. */
export function musicVolume(ducked: boolean): number {
  return ducked ? DUCKED_VOLUME : MUSIC_VOLUME;
}

export interface AudioControl {
  /** Lower the music while the intro video plays. */
  duck(on: boolean): void;
}

/**
 * Wire music to the window: starts on the first keydown or click (autoplay policy),
 * M toggles mute and announces via `announce`. Never throws.
 */
export function initAudio(announce: (text: string) => void): AudioControl {
  let audio: HTMLAudioElement | null = null;
  let started = false;
  let muted = false;
  let ducked = false;
  function start(): void {
    started = true;
    try {
      audio = new Audio("/audio/ambient.mp3");
      audio.loop = true;
      audio.volume = musicVolume(ducked);
      audio.muted = muted;
      audio.addEventListener("error", () => {});
      void audio.play()?.catch(() => {});
    } catch {
      audio = null;
    }
  }
  window.addEventListener("pointerdown", () => {
    if (!started) start();
  });
  window.addEventListener("keydown", (e: KeyboardEvent) => {
    try {
      if (!started) start();
      if (e.key === "m" || e.key === "M") {
        muted = toggleMuted(muted);
        if (audio) audio.muted = muted;
        announce(muted ? "Music off" : "Music on");
      }
    } catch {
      // Audio is optional; ignore any failure.
    }
  });
  return {
    duck(on: boolean): void {
      ducked = on;
      if (audio) audio.volume = musicVolume(on);
    },
  };
}
