// save.ts — localStorage save/restore of the engine's serialized state. App-side only.
import type { SerializedState } from "wraith-engine";

export const SAVE_KEY = "hostel13.save.v1";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStore(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Minimal shape check so a corrupt or foreign save is ignored, not restored. */
export function isSaveShape(v: unknown): v is SerializedState {
  const s = v as Record<string, unknown> | null;
  return (
    typeof s === "object" &&
    s !== null &&
    typeof s.currentRoomId === "string" &&
    Array.isArray(s.flags) &&
    typeof s.player === "object" &&
    s.player !== null
  );
}

export function saveGame(state: SerializedState, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: saving is optional.
  }
}

export function loadGame(store: Store | null = defaultStore()): SerializedState | null {
  try {
    const raw = store?.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSaveShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hasSave(store: Store | null = defaultStore()): boolean {
  return loadGame(store) !== null;
}

export function clearSave(store: Store | null = defaultStore()): void {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
