// fx.ts — footstep dust puffs (pure particle state; drawn by the renderer).

export interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number; // ms
  life: number; // ms
  r: number; // starting radius, px
}

export const MAX_PUFFS = 30;

export function spawnPuff(puffs: Puff[], x: number, y: number, rand: () => number = Math.random): void {
  if (puffs.length >= MAX_PUFFS) puffs.shift();
  puffs.push({
    x: x + (rand() - 0.5) * 8,
    y,
    vx: (rand() - 0.5) * 14,
    vy: -4 - rand() * 6,
    age: 0,
    life: 420 + rand() * 180,
    r: 4 + rand() * 3,
  });
}

/** Advance puffs in place and drop the ones that have expired. */
export function stepPuffs(puffs: Puff[], dtMs: number): void {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.age += dtMs;
    if (p.age >= p.life) {
      puffs.splice(i, 1);
      continue;
    }
    p.x += (p.vx * dtMs) / 1000;
    p.y += (p.vy * dtMs) / 1000;
  }
}
