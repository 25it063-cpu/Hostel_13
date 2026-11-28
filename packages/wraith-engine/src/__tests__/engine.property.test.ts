/**
 * Property-based tests for the EngineWorld save/restore and restart.
 *
 * Properties covered (task 6):
 *  - Property 8: State serialisation round-trip
 *    Feature: engine-world, Property 8: state serialisation round-trip
 *    Validates: Requirement 5.2
 *  - Property 9: Restart returns to initial state
 *    Feature: engine-world, Property 9: restart returns to initial state
 *    Validates: Requirement 5.3
 */

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { createEngineWorld } from "../engine.js";
import { Level, Room, Tile, Direction, LevelObject, GameState } from "../types.js";

// ---------------------------------------------------------------------------
// Shared level builder (mirrors movement.property.test.ts ring level)
// ---------------------------------------------------------------------------

/**
 * Build a ring of N rooms, each 6x6 with:
 *  - a forward door at (5,2) leading to room (i+1) % N
 *  - a back door at (0,3) leading to room (i-1+N) % N
 *  - entry points "from_prev" at (0,2) and "from_next" at (5,3)
 */
function buildRingLevel(nRooms: number): Level {
  const rooms: Room[] = [];
  for (let i = 0; i < nRooms; i++) {
    const nextIdx = (i + 1) % nRooms;
    const prevIdx = (i - 1 + nRooms) % nRooms;
    const objects: LevelObject[] = [
      {
        id: `door_${i}_fwd`,
        type: "door",
        position: { col: 5, row: 2 },
        targetRoom: `room${nextIdx}`,
        targetEntryPoint: "from_prev",
      },
      {
        id: `door_${i}_back`,
        type: "door",
        position: { col: 0, row: 3 },
        targetRoom: `room${prevIdx}`,
        targetEntryPoint: "from_next",
      },
    ];

    rooms.push({
      id: `room${i}`,
      width: 6,
      height: 6,
      walls: [
        { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
        { col: 3, row: 0 }, { col: 4, row: 0 }, { col: 5, row: 0 },
      ],
      objects,
      entryPoints: [
        { name: "from_prev", position: { col: 0, row: 2 } },
        { name: "from_next", position: { col: 5, row: 3 } },
      ],
    });
  }

  return {
    startRoom: "room0",
    startPosition: { col: 2, row: 2 },
    rooms,
  };
}

/** Random direction sequences of arbitrary length. */
const arbDirections = fc.array(
  fc.constantFrom<Direction>("north", "south", "east", "west"),
  { maxLength: 60 }
);

/** Random room counts for the ring. */
const arbNRooms = fc.integer({ min: 2, max: 4 });

// ---------------------------------------------------------------------------
// Property 8: State serialisation round-trip
// Feature: engine-world, Property 8: state serialisation round-trip
// ---------------------------------------------------------------------------

describe("Property 8: state serialisation round-trip", () => {
  /**
   * Validates: Requirement 5.2
   */

  it("save then JSON round-trip then restore yields an identical state", () => {
    // Feature: engine-world, Property 8: state serialisation round-trip
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);
        const engine = createEngineWorld(level);

        // Apply a random action sequence
        for (const dir of directions) {
          engine.dispatch({ type: "move", direction: dir });
        }

        // Save, then serialise through JSON (actual JSON string round-trip)
        const saved = engine.save();
        const jsonString = JSON.stringify(saved);
        const parsed: GameState = JSON.parse(jsonString);

        // Restart to move to a different state, then restore
        engine.restart();
        // Apply a few moves to diverge from parsed state before restoring
        engine.dispatch({ type: "move", direction: "east" });
        engine.dispatch({ type: "move", direction: "east" });

        // Restore the parsed state
        engine.restore(parsed);

        // The restored state must equal the parsed (saved) state (Requirement 5.2)
        expect(engine.state).toEqual(parsed);
      }),
      { numRuns: 100 }
    );
  });

  it("restore preserves every field: room, position, facing, roomStates, visitedRooms, moveCounter", () => {
    // Feature: engine-world, Property 8: state serialisation round-trip
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);
        const engine = createEngineWorld(level);

        for (const dir of directions) {
          engine.dispatch({ type: "move", direction: dir });
        }

        const saved = engine.save();

        engine.restart();
        engine.restore(saved);

        // Field-by-field verification
        expect(engine.state.currentRoomId).toBe(saved.currentRoomId);
        expect(engine.state.player.position).toEqual(saved.player.position);
        expect(engine.state.player.facing).toBe(saved.player.facing);
        expect(engine.state.moveCounter).toBe(saved.moveCounter);
        expect(engine.state.visitedRooms).toEqual(saved.visitedRooms);
        expect(engine.state.roomStates).toEqual(saved.roomStates);
        expect(engine.state.inventory).toEqual(saved.inventory);
        expect(engine.state.flags).toEqual(saved.flags);
      }),
      { numRuns: 100 }
    );
  });

  it("the saved snapshot is stable — a second save of the restored state is deep-equal", () => {
    // Feature: engine-world, Property 8: state serialisation round-trip
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);
        const engine = createEngineWorld(level);

        for (const dir of directions) {
          engine.dispatch({ type: "move", direction: dir });
        }

        const saved1 = engine.save();
        const json = JSON.stringify(saved1);
        engine.restore(JSON.parse(json));
        const saved2 = engine.save();

        expect(saved1).toEqual(saved2);
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 9: Restart returns to initial state
// Feature: engine-world, Property 9: restart returns to initial state
// ---------------------------------------------------------------------------

describe("Property 9: restart returns to initial state", () => {
  /**
   * Validates: Requirement 5.3
   */

  it("after any random action sequence, restart() yields the initial state", () => {
    // Feature: engine-world, Property 9: restart returns to initial state
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);
        const engine = createEngineWorld(level);
        const initial = engine.save();

        // Apply a random action sequence
        for (const dir of directions) {
          engine.dispatch({ type: "move", direction: dir });
        }

        // Restart
        engine.restart();

        // The state after restart must deep-equal the initial state
        expect(engine.state).toEqual(initial);
      }),
      { numRuns: 100 }
    );
  });

  it("restart works after multiple restart/move cycles", () => {
    // Feature: engine-world, Property 9: restart returns to initial state
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);
        const engine = createEngineWorld(level);
        const initial = engine.save();

        // Several cycles of random moves followed by restart
        for (let cycle = 0; cycle < 3; cycle++) {
          for (const dir of directions) {
            engine.dispatch({ type: "move", direction: dir });
          }
          engine.restart();
          expect(engine.state).toEqual(initial);
        }
      }),
      { numRuns: 50 }
    );
  });

  it("dispatch({ type: 'restart' }) is equivalent to engine.restart()", () => {
    // Feature: engine-world, Property 9: restart returns to initial state
    fc.assert(
      fc.property(arbNRooms, arbDirections, (nRooms, directions) => {
        const level = buildRingLevel(nRooms);

        // Two independent engines on the same level
        const engineA = createEngineWorld(level);
        const engineB = createEngineWorld(level);
        const initial = engineA.save();

        // Both follow the same random sequence
        for (const dir of directions) {
          engineA.dispatch({ type: "move", direction: dir });
          engineB.dispatch({ type: "move", direction: dir });
        }

        // Restart via the direct API vs. via dispatch
        engineA.restart();
        engineB.dispatch({ type: "restart" });

        expect(engineA.state).toEqual(initial);
        expect(engineB.state).toEqual(initial);
      }),
      { numRuns: 50 }
    );
  });
});
