import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { selectVariant } from "../variants.js";
import type { Condition, GameState, TextVariant } from "../types.js";

const id = fc.constantFrom("a", "b", "c", "d");

const condition: fc.Arbitrary<Condition> = fc.oneof(
  fc.record({ flag: id, set: fc.boolean() }),
  fc.record({ item: id, carried: fc.boolean() }),
  fc.record({ lock: id, unlocked: fc.boolean() })
);

const variant: fc.Arbitrary<TextVariant> = fc.record({
  conditions: fc.option(fc.array(condition, { maxLength: 3 }), { nil: undefined }),
  text: fc.string(),
});

// Valid list: the last variant (default) has no conditions.
const validList = fc
  .tuple(fc.array(variant, { maxLength: 5 }), fc.string())
  .map(([rest, text]): TextVariant[] => [...rest, { text }]);

const state = fc
  .record({
    flags: fc.uniqueArray(id),
    inventory: fc.uniqueArray(id),
    unlocked: fc.uniqueArray(id),
  })
  .map(
    (s) =>
      ({
        flags: s.flags,
        inventory: s.inventory,
        roomStates: { r: { unlockedObjectIds: s.unlocked } },
      }) as unknown as GameState
  );

describe("Property 2: Variant lists always yield text", () => {
  /** **Validates: Requirements 10.4** */
  it("selectVariant returns a variant for any valid list and state", () => {
    fc.assert(
      fc.property(validList, state, (list, s) => {
        const chosen = selectVariant(list, s);
        expect(chosen).toBeDefined();
        expect(list).toContain(chosen);
      })
    );
  });
});
