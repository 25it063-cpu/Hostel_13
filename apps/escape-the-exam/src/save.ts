// save.ts — localStorage save/resume. Uses the engine's own serialisation
// (engine.save() / engine.restore(): room, flags, unlocked doors, inventory)
// plus the app-side marks. App-side only.
import type { SerializedState } from "wraith-engine";

export const SAVE_KEY = "escape-the-exam:save";
export const SAVE_VERSION = 1;

export interface SaveData {
  v: typeof SAVE_VERSION;
  state: SerializedState;
  marks: number;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Validate untrusted JSON. Returns null for anything unusable or an unknown room. */
export function parseSave(raw: string | null, roomIds: readonly string[]): SaveData | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { v?: unknown; state?: { currentRoomId?: unknown }; marks?: unknown };
    if (o?.v !== SAVE_VERSION || typeof o.state !== "object" || o.state === null) return null;
    if (typeof o.state.currentRoomId !== "string" || !roomIds.includes(o.state.currentRoomId)) return null;
    if (typeof o.marks !== "number" || !Number.isFinite(o.marks)) return null;
    return { v: SAVE_VERSION, state: o.state as SerializedState, marks: Math.max(1, Math.round(o.marks)) };
  } catch {
    return null;
  }
}

export function writeSave(store: Store | null, data: Omit<SaveData, "v">): boolean {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, ...data }));
    return store !== null;
  } catch {
    return false;
  }
}

export function readSave(store: Store | null, roomIds: readonly string[]): SaveData | null {
  try {
    return parseSave(store?.getItem(SAVE_KEY) ?? null, roomIds);
  } catch {
    return null;
  }
}

export function clearSave(store: Store | null): void {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
