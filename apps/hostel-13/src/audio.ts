// audio.ts — looping ambient music. App-side only; never part of GameState.

/** Pure mute toggle. */
export function toggleMuted(muted: boolean): boolean {
  return !muted;
}

/**
 * Wire music to the window: starts on the first keydown (autoplay policy),
 * M toggles mute and announces via `announce`. Never throws.
 */
export function initAudio(announce: (text: string) => void): void {
  let audio: HTMLAudioElement | null = null;
  let started = false;
  let muted = false;

  function start(): void {
    started = true;
    try {
      audio = new Audio("/audio/ambient.mp3");
      audio.loop = true;
      audio.volume = 0.3;
      audio.muted = muted;
      audio.addEventListener("error", () => {});
      void audio.play()?.catch(() => {});
    } catch {
      audio = null;
    }
  }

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
}
