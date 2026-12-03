// introScenes.test.ts — every scene draws across its whole timeline without throwing.
import { describe, it, expect } from "vitest";
import { SCENE_MS } from "./intro.js";
import { drawScene1, drawScene2, drawScene3, drawScene4, drawScene5, finalLook } from "./introScenes.js";

function stubCtx(): CanvasRenderingContext2D {
  const grad = { addColorStop() {} };
  const base: Record<string, unknown> = {
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({}),
    measureText: () => ({ width: 100 }),
  };
  return new Proxy(base, {
    get: (t, k: string) => (k in t ? t[k] : () => undefined),
    set: (t, k: string, v) => {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe("intro scenes", () => {
  const scenes = [drawScene1, drawScene2, drawScene3, drawScene4, (c: Parameters<typeof drawScene1>[0]) => drawScene5(c, "ESCAPE THE EXAM")];
  for (const calm of [false, true]) {
    it(`draw every scene over its timeline (calm=${calm})`, () => {
      const g = stubCtx();
      scenes.forEach((draw, i) => {
        const dur = SCENE_MS[i];
        for (let ms = 0; ms < dur; ms += 100) {
          expect(() => draw({ g, local: ms / 1000, dur: dur / 1000, p: ms / dur, calm })).not.toThrow();
        }
      });
      expect(() => finalLook(g, 1280, 720, 1234, calm)).not.toThrow();
    });
  }
});
