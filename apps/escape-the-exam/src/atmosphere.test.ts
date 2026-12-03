// atmosphere.test.ts — pure helpers for lighting, dust puffs, typewriter and sfx.
import { describe, it, expect } from "vitest";
import { lightLevel, flicker, lightsForRoom, CONE_RANGE, AMBIENT_R, type Flashlight, type Light } from "./lighting.js";
import { spawnPuff, stepPuffs, MAX_PUFFS, type Puff } from "./fx.js";
import { visibleChars, shouldBlip } from "./typewriter.js";
import { footstepKind, roomToneFreq } from "./sfx.js";
import { TILE } from "./physics.js";
import type { Room } from "wraith-engine";

const fl: Flashlight = { on: true, x: 500, y: 500, angle: 0 };

describe("lightLevel", () => {
  it("is bright in the beam, dark behind the player and outside the range", () => {
    expect(lightLevel(500 + 200, 500, fl, [], 0)).toBeGreaterThan(0.4);
    expect(lightLevel(500 - 300, 500, fl, [], 0)).toBe(0);
    expect(lightLevel(500 + CONE_RANGE + 10, 500, fl, [], 0)).toBe(0);
    expect(lightLevel(500 + 200, 500 + 200, fl, [], 0)).toBe(0); // 45° off axis, outside the cone
  });

  it("keeps a small ambient circle with the flashlight off, and no beam", () => {
    const off = { ...fl, on: false };
    expect(lightLevel(500, 500, off, [], 0)).toBeGreaterThan(0.5);
    expect(lightLevel(500 + 200, 500, off, [], 0)).toBe(0);
    expect(lightLevel(500 + AMBIENT_R * 0.7 + 1, 500, off, [], 0)).toBe(0);
  });

  it("lets prop lights light their pool", () => {
    const lamp: Light = { x: 1000, y: 1000, r: 300, color: [255, 170, 80], intensity: 1, phase: 0 };
    expect(lightLevel(1000, 1000, fl, [lamp], 0, false)).toBeCloseTo(1);
    expect(lightLevel(1000 + 400, 1000, fl, [lamp], 0)).toBe(0);
  });

  it("flicker stays close to 1", () => {
    for (let t = 0; t < 5000; t += 37) {
      expect(Math.abs(flicker(t, 1.2, 0.06) - 1)).toBeLessThanOrEqual(0.06 + 1e-9);
    }
  });

  it("builds lamp pools for the library and office and glows for terminals", () => {
    const room = (id: string) =>
      ({ id, width: 12, height: 8, walls: [], objects: [{ id: "t", type: "terminal", position: { col: 4, row: 3 } }] }) as unknown as Room;
    expect(lightsForRoom(room("library")).length).toBe(3);
    expect(lightsForRoom(room("office")).length).toBe(2);
    expect(lightsForRoom(room("library"))[0].x).toBe(4.5 * TILE);
  });
});

describe("puffs", () => {
  it("expire and are capped", () => {
    const puffs: Puff[] = [];
    for (let i = 0; i < MAX_PUFFS + 10; i++) spawnPuff(puffs, 0, 0, () => 0.5);
    expect(puffs.length).toBe(MAX_PUFFS);
    stepPuffs(puffs, 100);
    expect(puffs.length).toBe(MAX_PUFFS);
    stepPuffs(puffs, 1000);
    expect(puffs.length).toBe(0);
  });
});

describe("typewriter", () => {
  it("reveals characters over time and clamps", () => {
    expect(visibleChars(0, 10)).toBe(0);
    expect(visibleChars(100, 100)).toBe(5);
    expect(visibleChars(10_000, 10)).toBe(10);
  });
  it("blips every second character, never on spaces", () => {
    expect(shouldBlip("ab cd", 0, 2)).toBe(true);
    expect(shouldBlip("ab cd", 2, 3)).toBe(false);
    expect(shouldBlip("ab  d", 3, 4)).toBe(false);
    expect(shouldBlip("abcd", 2, 2)).toBe(false);
  });
});

describe("sfx helpers", () => {
  it("alternates footstep timbre on a checker tile pattern", () => {
    expect(footstepKind(0, 0)).toBe("stone");
    expect(footstepKind(1, 0)).toBe("wood");
    expect(footstepKind(1, 1)).toBe("stone");
  });
  it("gives each room a stable hum in 48..72 Hz", () => {
    for (const id of ["entrance", "library", "office", "exam"]) {
      const f = roomToneFreq(id);
      expect(f).toBe(roomToneFreq(id));
      expect(f).toBeGreaterThanOrEqual(48);
      expect(f).toBeLessThanOrEqual(72);
    }
  });
});
