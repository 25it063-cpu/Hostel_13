// settings.ts — music volume, sound volume and mute, persisted in localStorage.
// App-side only; never part of GameState.

export interface Settings {
  music: number; // 0..1
  sound: number; // 0..1
  muted: boolean;
}

export const SETTINGS_KEY = "escape-the-exam:settings";
export const DEFAULT_SETTINGS: Settings = { music: 0.6, sound: 0.8, muted: false };

type Store = Pick<Storage, "getItem" | "setItem">;

const unit = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Validate untrusted JSON into Settings; anything invalid falls back to the default. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const o = JSON.parse(raw) as Partial<Settings> | null;
    return {
      music: unit(o?.music, DEFAULT_SETTINGS.music),
      sound: unit(o?.sound, DEFAULT_SETTINGS.sound),
      muted: o?.muted === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

const browserStore = (): Store | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

let current: Settings = parseSettings(browserStore()?.getItem(SETTINGS_KEY) ?? null);
const listeners = new Set<(s: Settings) => void>();

export const getSettings = (): Settings => ({ ...current });

export function updateSettings(patch: Partial<Settings>): void {
  current = parseSettings(JSON.stringify({ ...current, ...patch }));
  try {
    browserStore()?.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    // Storage may be full or blocked; settings still apply for this session.
  }
  for (const fn of listeners) fn(getSettings());
}

export function onSettingsChange(fn: (s: Settings) => void): void {
  listeners.add(fn);
}
