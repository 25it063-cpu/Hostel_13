// Wraith Engine — conditional text variants (engine-story).
// Requirements: 10.1-10.6.  Conditions only read state; flags never gate locks.

import { Condition, GameState, TextVariant } from "./types.js";

/** True when the condition holds in the given state. */
export function matches(c: Condition, s: GameState): boolean {
  if ("flag" in c) return s.flags.includes(c.flag) === c.set;
  if ("item" in c) return s.inventory.includes(c.item) === c.carried;
  const unlocked = Object.values(s.roomStates).some((r) =>
    r.unlockedObjectIds.includes(c.lock)
  );
  return unlocked === c.unlocked;
}

/** First variant whose conditions all match (empty/absent always match). */
export function selectVariant(
  v: TextVariant[],
  s: GameState
): TextVariant | undefined {
  return v.find((x) => (x.conditions ?? []).every((c) => matches(c, s)));
}

/** Add the variant's setFlags to state.flags, skipping flags already set. */
export function applySetFlags(v: TextVariant, s: GameState): void {
  for (const f of v.setFlags ?? []) {
    if (!s.flags.includes(f)) s.flags.push(f);
  }
}
