/**
 * Property-based tests for validateLevel()
 *
 * Property 2: Every out-of-bounds or colliding placement is reported
 *   Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
 *   Validates: Requirements 2.1–2.4, 2.6
 *
 * Property 12: Unreachable rooms are reported by name
 *   Feature: engine-world, Property 12: unreachable rooms reported by name
 *   Validates: Requirement 2.5
 */

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { validateLevel } from "../validator.js";
import { Level, Room, LevelObject, ValidationFinding } from "../types.js";

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const ROOM_WIDTH = 8;
const ROOM_HEIGHT = 8;

/** A tile guaranteed inside the room grid. */
const arbInBoundsTile = fc.record({
  col: fc.integer({ min: 0, max: ROOM_WIDTH - 1 }),
  row: fc.integer({ min: 0, max: ROOM_HEIGHT - 1 }),
});

/** A tile guaranteed OUTSIDE the room grid (at least one coord out of range). */
const arbOutOfBoundsTile = fc.oneof(
  // col out of range
  fc.record({
    col: fc.oneof(
      fc.integer({ min: ROOM_WIDTH, max: ROOM_WIDTH + 10 }),
      fc.integer({ min: -10, max: -1 })
    ),
    row: fc.integer({ min: 0, max: ROOM_HEIGHT - 1 }),
  }),
  // row out of range
  fc.record({
    col: fc.integer({ min: 0, max: ROOM_WIDTH - 1 }),
    row: fc.oneof(
      fc.integer({ min: ROOM_HEIGHT, max: ROOM_HEIGHT + 10 }),
      fc.integer({ min: -10, max: -1 })
    ),
  })
);

/** A simple valid room id. */
const arbRoomId = fc.stringMatching(/^[a-z][a-z0-9]{1,8}$/).filter((s) => s.length >= 2);

/** Build a base room with no objects, no walls, no entry points. */
function baseRoom(id: string): Room {
  return {
    id,
    width: ROOM_WIDTH,
    height: ROOM_HEIGHT,
    walls: [],
    objects: [],
    entryPoints: [],
  };
}

/** Build a minimal valid level with a single room and a safe start position. */
function singleRoomLevel(room: Room, startCol = 1, startRow = 1): Level {
  return {
    startRoom: room.id,
    startPosition: { col: startCol, row: startRow },
    rooms: [room],
  };
}

// ---------------------------------------------------------------------------
// Property 2: out-of-bounds or colliding placements are all reported
// Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
// ---------------------------------------------------------------------------

describe("Property 2: out-of-bounds and colliding placements reported", () => {
  /**
   * Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.6
   */

  it("every out-of-bounds object is reported (no early exit)", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        // Generate 1–4 unique object ids and out-of-bounds tiles for each
        fc.array(
          fc.record({
            id: fc.stringMatching(/^obj[a-z0-9]{3,6}$/).filter((s) => s.length >= 4),
            tile: arbOutOfBoundsTile,
          }),
          { minLength: 1, maxLength: 4 }
        ).filter((items) => {
          // ensure unique ids
          const ids = items.map((i) => i.id);
          return new Set(ids).size === ids.length;
        }),
        (badItems) => {
          const room = baseRoom("room1");
          room.objects = badItems.map(({ id, tile }) => ({
            id,
            type: "item" as const,
            position: tile,
            name: id,
            description: "d",
          }));
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");

          // Every out-of-bounds object must have at least one error message referencing its id
          for (const { id } of badItems) {
            const hasError = errors.some((f) => f.message.includes(id) && f.message.includes("outside"));
            expect(hasError).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it("every pair of colliding objects at the same tile is reported", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        arbInBoundsTile,
        fc.array(
          fc.stringMatching(/^itm[a-z0-9]{3,6}$/).filter((s) => s.length >= 4),
          { minLength: 2, maxLength: 4 }
        ).filter((ids) => new Set(ids).size === ids.length),
        (sharedTile, ids) => {
          // Avoid start position (1,1)
          if (sharedTile.col === 1 && sharedTile.row === 1) return;

          const room = baseRoom("room1");
          room.objects = ids.map((id) => ({
            id,
            type: "item" as const,
            position: { ...sharedTile },
            name: id,
            description: "d",
          }));
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");

          // At minimum n-1 collision errors for n objects on the same tile
          const collisionErrors = errors.filter((f) => f.message.includes("collides"));
          expect(collisionErrors.length).toBeGreaterThanOrEqual(ids.length - 1);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("out-of-bounds entry point is always reported", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        arbOutOfBoundsTile,
        (tile) => {
          const room = baseRoom("room1");
          room.entryPoints = [{ name: "oob_ep", position: tile }];
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          expect(
            errors.some((f) => f.message.includes("oob_ep") && f.message.includes("outside"))
          ).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("object on a wall tile is not reported as out-of-bounds (separate check)", () => {
    // Objects on walls are in-bounds; this test checks the bounds check doesn't
    // fire for objects that are in-bounds but on a wall (that's a different check
    // only for exits/doors, not general objects).
    fc.assert(
      fc.property(
        arbInBoundsTile,
        (wallTile) => {
          if (wallTile.col === 1 && wallTile.row === 1) return; // skip start pos
          const room = baseRoom("room1");
          room.walls = [wallTile];
          room.objects = [
            { id: "note1", type: "note", position: wallTile, variants: [{ text: "hi" }] },
          ];
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const outOfBoundsErrors = findings.filter(
            (f) => f.severity === "error" && f.message.includes("outside")
          );
          // Should have zero out-of-bounds errors (the tile is in-bounds)
          expect(outOfBoundsErrors).toHaveLength(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("entry point on a wall is always reported as an error", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        arbInBoundsTile,
        (wallTile) => {
          const room = baseRoom("room1");
          room.walls = [wallTile];
          room.entryPoints = [{ name: "wall_ep", position: wallTile }];
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          expect(errors.some((f) => f.message.includes("wall_ep") && f.message.includes("wall"))).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("object on start position is always reported as an error", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        // Pick a start position and place a non-door object there
        arbInBoundsTile,
        (startTile) => {
          const room = baseRoom("room1");
          const obj: LevelObject = {
            id: "blocker",
            type: "item",
            position: { ...startTile },
            name: "X",
            description: "Y",
          };
          room.objects = [obj];
          const level: Level = {
            startRoom: "room1",
            startPosition: { ...startTile },
            rooms: [room],
          };
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          expect(
            errors.some((f) => f.message.includes("blocker") && f.message.includes("start position"))
          ).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("object on an entry point is always reported as an error", () => {
    // Feature: engine-world, Property 2: out-of-bounds and colliding placements reported
    fc.assert(
      fc.property(
        arbInBoundsTile,
        (epTile) => {
          // Avoid start position (1,1) to prevent dual error confusion
          if (epTile.col === 1 && epTile.row === 1) return;
          const room = baseRoom("room1");
          room.entryPoints = [{ name: "ep_target", position: { ...epTile } }];
          room.objects = [
            { id: "ep_obj", type: "item", position: { ...epTile }, name: "X", description: "Y" },
          ];
          const level = singleRoomLevel(room);
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          expect(
            errors.some((f) => f.message.includes("ep_obj") && f.message.includes("entry point"))
          ).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 12: Unreachable rooms are reported by name
// Feature: engine-world, Property 12: unreachable rooms reported by name
// ---------------------------------------------------------------------------

describe("Property 12: unreachable rooms reported by name", () => {
  /**
   * Validates: Requirement 2.5
   */

  it("every room disconnected from the start is named in findings", () => {
    // Feature: engine-world, Property 12: unreachable rooms reported by name
    fc.assert(
      fc.property(
        // Generate 1–4 isolated room ids (no exits connecting them)
        fc.array(
          fc.stringMatching(/^isle[a-z]{2,4}$/).filter((s) => s.length >= 5),
          { minLength: 1, maxLength: 4 }
        ).filter((ids) => new Set(ids).size === ids.length),
        (islandIds) => {
          const startRoom = baseRoom("start");
          const islands = islandIds.map((id) => baseRoom(id));
          const level: Level = {
            startRoom: "start",
            startPosition: { col: 1, row: 1 },
            rooms: [startRoom, ...islands],
          };
          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          for (const id of islandIds) {
            expect(
              errors.some((f) => f.message.includes(id) && f.message.includes("unreachable"))
            ).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it("room reachable ONLY through a locked exit is NOT reported as unreachable", () => {
    // Feature: engine-world, Property 12: unreachable rooms reported by name
    fc.assert(
      fc.property(
        // Generate a valid room id for the locked room
        fc.stringMatching(/^locked[a-z]{2,4}$/).filter((s) => s.length >= 7),
        (lockedRoomId) => {
          const startRoom = baseRoom("start");
          // Add a locked door in the start room pointing to lockedRoomId
          startRoom.objects = [
            {
              id: "locked_exit",
              type: "door",
              position: { col: 5, row: 5 },
              targetRoom: lockedRoomId,
              targetEntryPoint: "ep_in_locked",
              lock: { type: "item", requiredItemId: "magic_key", lockedMessage: "It is locked." },
            },
          ];
          startRoom.entryPoints = [{ name: "ep_in_start", position: { col: 2, row: 2 } }];

          const lockedRoom = baseRoom(lockedRoomId);
          lockedRoom.entryPoints = [{ name: "ep_in_locked", position: { col: 1, row: 1 } }];
          lockedRoom.objects = [
            {
              id: "return_door",
              type: "door",
              position: { col: 0, row: 1 },
              targetRoom: "start",
              targetEntryPoint: "ep_in_start",
            },
          ];

          const level: Level = {
            startRoom: "start",
            startPosition: { col: 1, row: 1 },
            rooms: [startRoom, lockedRoom],
          };

          const findings = validateLevel(level);
          const errors = findings.filter((f) => f.severity === "error");
          // The locked room must NOT be reported as unreachable
          expect(
            errors.some((f) => f.message.includes(lockedRoomId) && f.message.includes("unreachable"))
          ).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("fully connected level has zero unreachable-room findings", () => {
    // Feature: engine-world, Property 12: unreachable rooms reported by name
    fc.assert(
      fc.property(
        // Generate a chain length 2–4
        fc.integer({ min: 2, max: 4 }),
        (chainLength) => {
          // Build a linear chain: room0 → room1 → … → room(n-1), each with back door
          const rooms: Room[] = [];
          for (let i = 0; i < chainLength; i++) {
            const r = baseRoom(`chain${i}`);
            if (i < chainLength - 1) {
              // Forward exit
              r.objects = [
                {
                  id: `fwd_${i}`,
                  type: "door",
                  position: { col: 5, row: 5 },
                  targetRoom: `chain${i + 1}`,
                  targetEntryPoint: `ep_from_${i}`,
                },
              ];
            }
            if (i > 0) {
              // Back entry point
              r.entryPoints = [{ name: `ep_from_${i - 1}`, position: { col: 1, row: 1 } }];
            }
            rooms.push(r);
          }
          const level: Level = {
            startRoom: "chain0",
            startPosition: { col: 2, row: 2 },
            rooms,
          };
          const findings = validateLevel(level);
          const unreachableErrors = findings.filter(
            (f) => f.severity === "error" && f.message.includes("unreachable")
          );
          expect(unreachableErrors).toHaveLength(0);
        }
      ),
      { numRuns: 100 }
    );
  });
});
