// save.test.ts — save/load round trip and corrupt-data handling.
import { describe, it, expect } from "vitest";
import { saveGame, loadGame, hasSave, clearSave, SAVE_KEY } from "./save.js";

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const state = { currentRoomId: "archive", flags: ["a"], player: { position: { col: 1, row: 2 } } } as never;

describe("save", () => {
  it("round-trips and clears", () => {
    const s = memStore();
    expect(hasSave(s)).toBe(false);
    saveGame(state, s);
    expect(hasSave(s)).toBe(true);
    expect(loadGame(s)).toEqual(state);
    clearSave(s);
    expect(loadGame(s)).toBeNull();
  });
  it("ignores corrupt or malformed saves", () => {
    const s = memStore();
    s.setItem(SAVE_KEY, "{nope");
    expect(loadGame(s)).toBeNull();
    s.setItem(SAVE_KEY, JSON.stringify({ currentRoomId: 3 }));
    expect(loadGame(s)).toBeNull();
  });
  it("tolerates missing storage", () => {
    expect(loadGame(null)).toBeNull();
    expect(() => saveGame(state, null)).not.toThrow();
  });
});
