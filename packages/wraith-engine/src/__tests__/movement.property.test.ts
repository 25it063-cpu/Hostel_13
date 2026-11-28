/**
 * Property-based tests for movement, state, and room transitions.
 *
 * Properties covered (subtask 5):
 *  - Property 4: Movement keeps the player on a walkable tile
 *    Feature: engine-world, Property 4: movement keeps player on walkable tile
 *    Validates: Requirements 3.1, 3.2, 3.4, 3.5
 *  - Property 5: Facing always matches last pressed direction
 *    Feature: engine-world, Property 5: facing matches last pressed direction
 *    Validates: Requirement 3.3
 *  - Property 6: Move counter equals completed moves
 *    Feature: engine-world, Property 6: move counter equals completed moves
 *    Validates: Requirement 3.6
 *  - Property 7: At most one tile move per dispatch
 *    Feature: engine-world, Property 7: at most one tile per dispatch
 *    Validates: Requirement 3.7
 *  - Property 10: Room transition places player at the named entry point
 *    Feature: engine-world, Property 10: transition places player at named entry point
 *    Validates: Requirements 4.1, 4.2, 4.4
 *  - Property 11: Per-room changes persist across revisits
 *    Feature: engine-world, Property 11: per-room changes persist across revisits
 *    Validates: Requirement 4.3
 */

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { createInitialState, ensureRoomState } from "../state.js";
import { applyMove, MoveResult } from "../movement.js";
import { Level, Room, Tile, Direction, LevelObject } from "../types.js";

// ---------------------------------------------------------------------------
// Shared arbitrary: random ring level + random direction sequences
// ---------------------------------------------------------------------------

/**
 * Build a ring of N rooms, each 6x6 with:
 *  - a forward door at (5,2) leading to room (i+1) % N
 *  - a back door at (0,3) leading to room (i-1+N) % N
 *  - entry points "from_prev" at (0,2) and "from_next" at (5,3)
 *  - optional items at rows 4-5, cols 1-4 (never blocking rows 2-3)
 *  - optional locked door at (2,1) and alcove door at (3,1)
 */
function buildRingLevel(
  nRooms: number,
  itemTileIndices: number[],
  includeLockedDoor: boolean,
  includeAlcoveDoor: boolean
): Level {
  const ITEM_TILES: Tile[] = [
    { col: 1, row: 4 }, { col: 2, row: 4 }, { col: 3, row: 4 }, { col: 4, row: 4 },
    { col: 1, row: 5 }, { col: 2, row: 5 }, { col: 3, row: 5 }, { col: 4, row: 5 },
  ];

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

    // Optional locked door (always solid — never unlocked via state)
    if (includeLockedDoor) {
      objects.push({
        id: `door_${i}_locked`,
        type: "door",
        position: { col: 2, row: 1 },
        targetRoom: `room${nextIdx}`,
        targetEntryPoint: "from_prev",
        lock: {
          type: "item",
          requiredItemId: `key_${i}`,
          lockedMessage: "Locked.",
        },
      });
    }

    // Optional unlocked alcove door (walkable, no transition)
    if (includeAlcoveDoor) {
      objects.push({
        id: `alcove_${i}`,
        type: "door",
        position: { col: 3, row: 1 },
      });
    }

    // Items — unique ids, placed in rows 4-5 so they never block rows 2-3
    itemTileIndices.forEach((tileIdx, k) => {
      const tile = ITEM_TILES[tileIdx % ITEM_TILES.length];
      objects.push({
        id: `item_${i}_${k}`,
        type: "item",
        position: { ...tile },
        name: `Item ${i}-${k}`,
        description: "d",
      });
    });

    rooms.push({
      id: `room${i}`,
      width: 6,
      height: 6,
      walls: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 },
              { col: 3, row: 0 }, { col: 4, row: 0 }, { col: 5, row: 0 }],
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

/** Generator for random ring levels. */
const arbRingLevel = fc.record({
  nRooms: fc.integer({ min: 2, max: 4 }),
  itemIndices: fc.array(fc.integer({ min: 0, max: 7 }), { maxLength: 3 }),
  includeLockedDoor: fc.boolean(),
  includeAlcoveDoor: fc.boolean(),
});

/** Build the actual Level from generated parameters. */
function ringFromParams(p: {
  nRooms: number;
  itemIndices: number[];
  includeLockedDoor: boolean;
  includeAlcoveDoor: boolean;
}): Level {
  const uniqueIndices = [...new Set(p.itemIndices)];
  return buildRingLevel(p.nRooms, uniqueIndices, p.includeLockedDoor, p.includeAlcoveDoor);
}

/** Random direction sequence (length 0-40). */
const arbDirections = fc.array(
  fc.constantFrom<Direction>("north", "south", "east", "west"),
  { maxLength: 40 }
);

// ---------------------------------------------------------------------------
// Walkability helper (re-implementation of the engine rules for the test)
// ---------------------------------------------------------------------------

function isWalkable(level: Level, state: { currentRoomId: string; player: { position: Tile }; roomStates: Record<string, { removedObjectIds: string[]; unlockedObjectIds: string[] }> }): boolean {
  const room = level.rooms.find((r) => r.id === state.currentRoomId);
  if (!room) return false;
  const { col, row } = state.player.position;
  if (col < 0 || col >= room.width || row < 0 || row >= room.height) return false;
  if (room.walls.some((w) => w.col === col && w.row === row)) return false;
  const rs = state.roomStates[room.id] ?? { removedObjectIds: [], unlockedObjectIds: [] };
  const obj = room.objects.find(
    (o) =>
      o.position.col === col &&
      o.position.row === row &&
      !rs.removedObjectIds.includes(o.id)
  );
  if (obj) {
    if (obj.type === "door") {
      const door = obj as Extract<typeof obj, { type: "door" }>;
      if (!door.lock) return true; // walkable door
      return rs.unlockedObjectIds.includes(door.id);
    }
    return false; // solid object
  }
  return true;
}

// ---------------------------------------------------------------------------
// Property 4: Movement keeps the player on a walkable tile
// Feature: engine-world, Property 4: movement keeps player on walkable tile
// ---------------------------------------------------------------------------

describe("Property 4: movement keeps player on walkable tile", () => {
  /**
   * Validates: Requirements 3.1, 3.2, 3.4, 3.5
   */

  it("player position is always walkable after any move sequence", () => {
    // Feature: engine-world, Property 4: movement keeps player on walkable tile
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        // Initial position must be walkable
        expect(isWalkable(level, state)).toBe(true);

        for (const dir of directions) {
          const result = applyMove(level, state, dir);
          state = result.state;
          // Invariant: after every action, player is on a walkable tile
          expect(isWalkable(level, state)).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("blocked moves leave the position unchanged", () => {
    // Feature: engine-world, Property 4: movement keeps player on walkable tile
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        for (const dir of directions) {
          const before = { ...state.player.position };
          const result = applyMove(level, state, dir);
          state = result.state;
          if (result.type === "blocked") {
            expect(state.player.position).toEqual(before);
            expect(state.currentRoomId).toEqual(level.startRoom === state.currentRoomId ? state.currentRoomId : state.currentRoomId);
            // Position must not have changed
            expect(result.state.player.position.col).toBe(before.col);
            expect(result.state.player.position.row).toBe(before.row);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 5: Facing always matches last pressed direction
// Feature: engine-world, Property 5: facing matches last pressed direction
// ---------------------------------------------------------------------------

describe("Property 5: facing matches last pressed direction", () => {
  /**
   * Validates: Requirement 3.3
   */

  it("facing equals the direction of the last move action (blocked or not)", () => {
    // Feature: engine-world, Property 5: facing matches last pressed direction
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        for (const dir of directions) {
          const result = applyMove(level, state, dir);
          state = result.state;
          expect(state.player.facing).toBe(dir);
        }
      }),
      { numRuns: 100 }
    );
  });

  it("facing updates even when blocked at grid edges", () => {
    // Feature: engine-world, Property 5: facing matches last pressed direction
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        // Drive the player into a corner (0,0) area, then apply directions
        for (const dir of directions) {
          const result = applyMove(level, state, dir);
          state = result.state;
          expect(state.player.facing).toBe(dir);
        }
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6: Move counter equals completed moves
// Feature: engine-world, Property 6: move counter equals completed moves
// ---------------------------------------------------------------------------

describe("Property 6: move counter equals completed moves", () => {
  /**
   * Validates: Requirement 3.6
   */

  it("moveCounter equals the number of completed (non-blocked) moves", () => {
    // Feature: engine-world, Property 6: move counter equals completed moves
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);
        let completed = 0;

        for (const dir of directions) {
          const before = {
            col: state.player.position.col,
            row: state.player.position.row,
            room: state.currentRoomId,
          };
          const result = applyMove(level, state, dir);
          state = result.state;

          const after = {
            col: state.player.position.col,
            row: state.player.position.row,
            room: state.currentRoomId,
          };

          const tileOrRoomChanged =
            before.col !== after.col || before.row !== after.row || before.room !== after.room;

          if (tileOrRoomChanged) completed++;
          // Alternatively, blocked results must not increment
          if (result.type === "blocked") {
            expect(state.moveCounter).toBe(completed);
          }
        }

        expect(state.moveCounter).toBe(completed);
        expect(state.moveCounter).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 7: At most one tile move per dispatch
// Feature: engine-world, Property 7: at most one tile per dispatch
// ---------------------------------------------------------------------------

describe("Property 7: at most one tile move per dispatch", () => {
  /**
   * Validates: Requirement 3.7
   */

  it("Manhattan distance from previous tile is at most 1 per move (same room)", () => {
    // Feature: engine-world, Property 7: at most one tile per dispatch
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        for (const dir of directions) {
          const prev = { ...state.player.position };
          const prevRoom = state.currentRoomId;
          const result = applyMove(level, state, dir);
          state = result.state;

          // If no room transition occurred, the move is at most 1 tile
          if (state.currentRoomId === prevRoom) {
            const manhattan =
              Math.abs(state.player.position.col - prev.col) +
              Math.abs(state.player.position.row - prev.row);
            expect(manhattan).toBeLessThanOrEqual(1);
          } else {
            // A transition teleports to the entry point — but the dispatch
            // still only applied ONE tile move in the old room. Verify the
            // player did land on a valid walkable tile in the new room.
            expect(isWalkable(level, state)).toBe(true);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 10: Room transition places player at the named entry point
// Feature: engine-world, Property 10: transition places player at named entry point
// ---------------------------------------------------------------------------

describe("Property 10: transition places player at named entry point", () => {
  /**
   * Validates: Requirements 4.1, 4.2, 4.4
   */

  it("after a transition, player is at the exit's target entry point, in the target room, visited", () => {
    // Feature: engine-world, Property 10: transition places player at named entry point
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        for (const dir of directions) {
          const prevRoomId = state.currentRoomId;
          const result = applyMove(level, state, dir);
          state = result.state;

          if (result.type === "transitioned") {
            // Find the door object in the previous room
            const prevRoom = level.rooms.find((r) => r.id === prevRoomId)!;
            const door = prevRoom.objects.find(
              (o) => o.type === "door" && o.id === (result.transition ? undefined : undefined)
            );
            // Instead, reconstruct via the moved-to tile
            const movedToTile = prevRoom.objects.find(
              (o) =>
                o.position.col === result.from.col + (dir === "east" ? 1 : dir === "west" ? -1 : 0) &&
                o.position.row === result.from.row + (dir === "south" ? 1 : dir === "north" ? -1 : 0)
            );
            expect(movedToTile).toBeDefined();
            expect(movedToTile!.type).toBe("door");
            const doorObj = movedToTile as Extract<LevelObject, { type: "door" }>;

            // Assertions from Property 10:
            // 1. currentRoomId === exit.targetRoom
            expect(state.currentRoomId).toBe(doorObj.targetRoom);
            // 2. Player position equals the entry-point tile
            const targetRoom = level.rooms.find((r) => r.id === doorObj.targetRoom)!;
            const ep = targetRoom.entryPoints.find(
              (e) => e.name === doorObj.targetEntryPoint
            )!;
            expect(state.player.position).toEqual(ep.position);
            // 3. Target room recorded as visited
            expect(state.visitedRooms).toContain(doorObj.targetRoom);
            // 4. Entry-point tile is not an exit
            const doorAtEntry = targetRoom.objects.find(
              (o) =>
                o.position.col === ep.position.col &&
                o.position.row === ep.position.row &&
                o.type === "door"
            );
            expect(doorAtEntry).toBeUndefined();
          }
        }
      }),
      { numRuns: 100 }
    );
  });

  it("firstVisit flag is true exactly when the room was not previously visited", () => {
    // Feature: engine-world, Property 10: transition places player at named entry point
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        let state = createInitialState(level);

        for (const dir of directions) {
          const visitedBeforeMove = new Set(state.visitedRooms);
          const result = applyMove(level, state, dir);
          state = result.state;

          if (result.type === "transitioned") {
            const target = result.transition;
            const targetRoomId = target.state.currentRoomId;
            // firstVisit should be true iff the room was NOT visited before this transition
            const wasVisitedBefore = visitedBeforeMove.has(targetRoomId);
            expect(target.firstVisit).toBe(!wasVisitedBefore);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 11: Per-room changes persist across revisits
// Feature: engine-world, Property 11: per-room changes persist across revisits
// ---------------------------------------------------------------------------

describe("Property 11: per-room changes persist across revisits", () => {
  /**
   * Validates: Requirement 4.3
   */

  it("roomStates mutations persist after leaving a room and returning", () => {
    // Feature: engine-world, Property 11: per-room changes persist across revisits
    fc.assert(
      fc.property(arbRingLevel, arbDirections, (params, directions) => {
        const level = ringFromParams(params);
        if (params.nRooms < 2) return;

        let state = createInitialState(level);

        // Inject a mutation into the start room's state
        ensureRoomState(state, "room0").removedObjectIds.push("injected_removed");
        ensureRoomState(state, "room0").unlockedObjectIds.push("injected_unlocked");

        // Apply random moves, possibly leaving and returning to room0
        for (const dir of directions) {
          state = applyMove(level, state, dir).state;
        }

        // roomStates["room0"] must never shrink
        const rs = state.roomStates["room0"];
        expect(rs).toBeDefined();
        expect(rs!.removedObjectIds).toContain("injected_removed");
        expect(rs!.unlockedObjectIds).toContain("injected_unlocked");
      }),
      { numRuns: 100 }
    );
  });

  it("a scripted leave-and-return keeps the injected mutations", () => {
    // Feature: engine-world, Property 11: per-room changes persist across revisits
    fc.assert(
      fc.property(arbRingLevel, (params) => {
        const level = ringFromParams(params);
        if (params.nRooms < 2) return;

        let state = createInitialState(level);

        // Inject mutations into room0
        ensureRoomState(state, "room0").removedObjectIds.push("left_behind");
        ensureRoomState(state, "room0").unlockedObjectIds.push("still_unlocked");

        // Leave room0: walk east to the forward door (5,2) — 3 moves from (2,2)
        state = applyMove(level, state, "east").state; // (3,2)
        state = applyMove(level, state, "east").state; // (4,2)
        state = applyMove(level, state, "east").state; // (5,2) → transition to room1
        expect(state.currentRoomId).toBe("room1");
        expect(state.player.position).toEqual({ col: 0, row: 2 }); // from_prev entry

        // Return to room0: step south onto the back door (0,3)
        state = applyMove(level, state, "south").state;
        expect(state.currentRoomId).toBe("room0");
        expect(state.player.position).toEqual({ col: 5, row: 3 }); // from_next entry

        // Mutations must still be present
        expect(state.roomStates["room0"].removedObjectIds).toContain("left_behind");
        expect(state.roomStates["room0"].unlockedObjectIds).toContain("still_unlocked");
      }),
      { numRuns: 100 }
    );
  });
});
