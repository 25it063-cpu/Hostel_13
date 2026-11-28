/**
 * Unit tests for validateLevel() — Structural Validator
 *
 * Covers every error and warning check individually:
 *  - Start position walkable
 *  - Object in-bounds
 *  - Exit / entry point not on wall
 *  - No two objects on same tile
 *  - No object on start position or entry point
 *  - Entry point not on exit tile
 *  - Entry point names unique per room
 *  - Every room reachable from start
 *  - Locked exit does NOT cause false unreachable finding
 *  - All findings reported (no early exit)
 *  - Warnings: ghost ≥ 20 words, note/terminal ≥ 40 words
 */

import { describe, expect, it } from "vitest";
import { validateLevel } from "../validator.js";
import { Level, Room, LevelObject, ValidationFinding } from "../types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoom(overrides: Partial<Room> & Pick<Room, "id">): Room {
  return {
    width: 10,
    height: 10,
    walls: [],
    objects: [],
    entryPoints: [],
    ...overrides,
  };
}

function makeLevel(overrides: Partial<Level> & { rooms: Room[] }): Level {
  return {
    startRoom: overrides.rooms[0].id,
    startPosition: { col: 1, row: 1 },
    ...overrides,
  };
}

function errorMessages(findings: ValidationFinding[]): string[] {
  return findings.filter((f) => f.severity === "error").map((f) => f.message);
}

function warningMessages(findings: ValidationFinding[]): string[] {
  return findings.filter((f) => f.severity === "warning").map((f) => f.message);
}

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe("validateLevel — happy path", () => {
  it("returns no findings for a valid minimal level", () => {
    const level = makeLevel({
      rooms: [makeRoom({ id: "room1" })],
    });
    expect(validateLevel(level)).toHaveLength(0);
  });

  it("returns no findings for a multi-room level with valid exits", () => {
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({
          id: "lobby",
          objects: [
            {
              id: "d1",
              type: "door",
              position: { col: 5, row: 5 },
              targetRoom: "east",
              targetEntryPoint: "from_lobby",
            },
          ],
          entryPoints: [{ name: "from_east", position: { col: 0, row: 1 } }],
        }),
        makeRoom({
          id: "east",
          objects: [
            {
              id: "d2",
              type: "door",
              position: { col: 0, row: 5 },
              targetRoom: "lobby",
              targetEntryPoint: "from_east",
            },
          ],
          entryPoints: [{ name: "from_lobby", position: { col: 1, row: 5 } }],
        }),
      ],
    };
    expect(validateLevel(level)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Check 1: Start position walkable
// ---------------------------------------------------------------------------

describe("validateLevel — start position", () => {
  it("reports error when start position is outside the grid", () => {
    const level = makeLevel({
      rooms: [makeRoom({ id: "room1", width: 5, height: 5 })],
      startPosition: { col: 10, row: 10 },
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("start position") && m.includes("outside"))).toBe(true);
  });

  it("reports error when start position is on a wall", () => {
    const level = makeLevel({
      rooms: [makeRoom({ id: "room1", walls: [{ col: 1, row: 1 }] })],
      startPosition: { col: 1, row: 1 },
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("start position") && m.includes("wall"))).toBe(true);
  });

  it("reports error when start position is occupied by a solid (non-door) object", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "note1", type: "note", position: { col: 1, row: 1 }, variants: [{ text: "hi" }] },
          ],
        }),
      ],
      startPosition: { col: 1, row: 1 },
    });
    // The checkObjectsOnSpecialTiles reports object on start position; checkStartPosition only reports solid objects
    const errors = errorMessages(validateLevel(level));
    expect(
      errors.some((m) => m.includes("note1") && (m.includes("start position") || m.includes("occupies")))
    ).toBe(true);
  });

  it("does NOT report start position occupied when door has no lock (door is walkable)", () => {
    // Unlocked door (no lock field) at start position is walkable — not an error
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "d1", type: "door", position: { col: 1, row: 1 } },
          ],
        }),
      ],
      startPosition: { col: 1, row: 1 },
    });
    // The object-on-start-position check fires regardless of solidity,
    // but checkStartPosition (solid object) should not fire for a no-lock door.
    // The checkObjectsOnSpecialTiles DOES fire since the object is physically on that tile.
    const errors = errorMessages(validateLevel(level));
    // We expect the "object occupies start position" error from checkObjectsOnSpecialTiles
    expect(errors.some((m) => m.includes("d1") && m.includes("start position"))).toBe(true);
    // But NOT the "occupied by solid object" message from checkStartPosition
    expect(errors.some((m) => m.includes("solid object"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Check 2: Object in-bounds
// ---------------------------------------------------------------------------

describe("validateLevel — object bounds", () => {
  it("reports error when an object is outside the grid", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          width: 5,
          height: 5,
          objects: [
            { id: "note1", type: "note", position: { col: 10, row: 0 }, variants: [{ text: "hi" }] },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("note1") && m.includes("outside"))).toBe(true);
  });

  it("reports error for negative column", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "item1", type: "item", position: { col: -1, row: 1 }, name: "X", description: "Y" },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("item1") && m.includes("outside"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Check 3: Exits and entry points not on walls
// ---------------------------------------------------------------------------

describe("validateLevel — exits and entry points on walls", () => {
  it("reports error when an exit/door is on a wall", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          walls: [{ col: 3, row: 3 }],
          objects: [
            { id: "d1", type: "door", position: { col: 3, row: 3 }, targetRoom: "room2", targetEntryPoint: "ep1" },
          ],
        }),
        makeRoom({
          id: "room2",
          entryPoints: [{ name: "ep1", position: { col: 1, row: 1 } }],
          objects: [
            { id: "d2", type: "door", position: { col: 1, row: 1 }, targetRoom: "room1", targetEntryPoint: "ep_lobby" },
          ],
        }),
      ],
    });
    // Add ep_lobby to room1
    level.rooms[0].entryPoints = [{ name: "ep_lobby", position: { col: 2, row: 2 } }];
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("d1") && m.includes("wall"))).toBe(true);
  });

  it("reports error when an entry point is on a wall", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          walls: [{ col: 0, row: 0 }],
          entryPoints: [{ name: "ep1", position: { col: 0, row: 0 } }],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("ep1") && m.includes("wall"))).toBe(true);
  });

  it("reports error when an entry point is outside the grid", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          width: 5,
          height: 5,
          entryPoints: [{ name: "out_ep", position: { col: 10, row: 0 } }],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("out_ep") && m.includes("outside"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Check 4a: No two objects on the same tile
// ---------------------------------------------------------------------------

describe("validateLevel — object collisions", () => {
  it("reports error when two objects occupy the same tile", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "note1", type: "note", position: { col: 3, row: 3 }, variants: [{ text: "a" }] },
            { id: "item1", type: "item", position: { col: 3, row: 3 }, name: "Key", description: "A key" },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("collides"))).toBe(true);
  });

  it("does not report collision when objects are on different tiles", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "note1", type: "note", position: { col: 2, row: 3 }, variants: [{ text: "a" }] },
            { id: "item1", type: "item", position: { col: 3, row: 3 }, name: "Key", description: "A key" },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("collides"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Check 4b: No object on start position or entry points
// ---------------------------------------------------------------------------

describe("validateLevel — objects on special tiles", () => {
  it("reports error when an object is on the start position", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            { id: "item1", type: "item", position: { col: 1, row: 1 }, name: "Key", description: "X" },
          ],
        }),
      ],
      startPosition: { col: 1, row: 1 },
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("item1") && m.includes("start position"))).toBe(true);
  });

  it("reports error when an object is on an entry point", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          entryPoints: [{ name: "ep1", position: { col: 4, row: 4 } }],
          objects: [
            { id: "note1", type: "note", position: { col: 4, row: 4 }, variants: [{ text: "hi" }] },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("note1") && m.includes("entry point"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Check: Entry point not on exit tile
// ---------------------------------------------------------------------------

describe("validateLevel — entry point on exit tile", () => {
  it("reports error when an entry point sits on an exit tile", () => {
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({
          id: "lobby",
          // The exit is at (5,5); we place an entry point there too
          objects: [
            { id: "d1", type: "door", position: { col: 5, row: 5 }, targetRoom: "east", targetEntryPoint: "from_lobby" },
          ],
          entryPoints: [{ name: "from_east", position: { col: 5, row: 5 } }],
        }),
        makeRoom({
          id: "east",
          entryPoints: [{ name: "from_lobby", position: { col: 1, row: 1 } }],
          objects: [
            { id: "d2", type: "door", position: { col: 0, row: 5 }, targetRoom: "lobby", targetEntryPoint: "from_east" },
          ],
        }),
      ],
    };
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("from_east") && m.includes("exit"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Check: Entry point names unique per room
// ---------------------------------------------------------------------------

describe("validateLevel — duplicate entry point names", () => {
  it("reports error when two entry points in the same room share a name", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          entryPoints: [
            { name: "entrance", position: { col: 1, row: 2 } },
            { name: "entrance", position: { col: 3, row: 4 } },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("duplicate entry point name") && m.includes("entrance"))).toBe(true);
  });

  it("does not report duplicate when names are different", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          entryPoints: [
            { name: "entrance_a", position: { col: 1, row: 2 } },
            { name: "entrance_b", position: { col: 3, row: 4 } },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("duplicate entry point name"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Check: Room reachability
// ---------------------------------------------------------------------------

describe("validateLevel — room reachability", () => {
  it("reports error when a room is unreachable from start", () => {
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({ id: "lobby" }),            // no exits
        makeRoom({ id: "stranded_room" }),    // unreachable
      ],
    };
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("stranded_room") && m.includes("unreachable"))).toBe(true);
  });

  it("names each unreachable room separately", () => {
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({ id: "lobby" }),
        makeRoom({ id: "island_a" }),
        makeRoom({ id: "island_b" }),
      ],
    };
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("island_a"))).toBe(true);
    expect(errors.some((m) => m.includes("island_b"))).toBe(true);
  });

  it("does NOT report unreachable when a locked exit connects the room", () => {
    // Locked exits are treated as passable for reachability.
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({
          id: "lobby",
          objects: [
            {
              id: "locked_door",
              type: "door",
              position: { col: 5, row: 5 },
              targetRoom: "locked_room",
              targetEntryPoint: "from_lobby",
              lock: { type: "item", requiredItemId: "key1", lockedMessage: "Locked!" },
            },
          ],
        }),
        makeRoom({
          id: "locked_room",
          entryPoints: [{ name: "from_lobby", position: { col: 1, row: 1 } }],
          objects: [
            {
              id: "d_back",
              type: "door",
              position: { col: 0, row: 1 },
              targetRoom: "lobby",
              targetEntryPoint: "from_locked",
            },
          ],
        }),
      ],
    };
    level.rooms[0].entryPoints = [{ name: "from_locked", position: { col: 2, row: 2 } }];
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("locked_room") && m.includes("unreachable"))).toBe(false);
  });

  it("does not report unreachable for all-connected rooms", () => {
    const level: Level = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({
          id: "lobby",
          objects: [
            { id: "d1", type: "door", position: { col: 5, row: 5 }, targetRoom: "east", targetEntryPoint: "ep_e" },
          ],
          entryPoints: [{ name: "ep_lobby", position: { col: 0, row: 1 } }],
        }),
        makeRoom({
          id: "east",
          entryPoints: [{ name: "ep_e", position: { col: 1, row: 1 } }],
          objects: [
            { id: "d2", type: "door", position: { col: 0, row: 5 }, targetRoom: "lobby", targetEntryPoint: "ep_lobby" },
          ],
        }),
      ],
    };
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("unreachable"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// All findings reported — no early exit
// ---------------------------------------------------------------------------

describe("validateLevel — all findings collected (no early exit)", () => {
  it("reports all out-of-bounds objects in a room, not just the first", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          width: 5,
          height: 5,
          objects: [
            { id: "a", type: "item", position: { col: 10, row: 0 }, name: "A", description: "A" },
            { id: "b", type: "item", position: { col: 11, row: 0 }, name: "B", description: "B" },
            { id: "c", type: "item", position: { col: 12, row: 0 }, name: "C", description: "C" },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    const outOfBounds = errors.filter((m) => m.includes("outside"));
    expect(outOfBounds.length).toBeGreaterThanOrEqual(3);
  });

  it("reports both collision and out-of-bounds together", () => {
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          width: 5,
          height: 5,
          objects: [
            // Two items at same (in-bounds) tile
            { id: "x1", type: "item", position: { col: 2, row: 2 }, name: "X1", description: "D" },
            { id: "x2", type: "item", position: { col: 2, row: 2 }, name: "X2", description: "D" },
            // One item out of bounds
            { id: "oob", type: "item", position: { col: 99, row: 0 }, name: "OOB", description: "D" },
          ],
        }),
      ],
    });
    const errors = errorMessages(validateLevel(level));
    expect(errors.some((m) => m.includes("collides"))).toBe(true);
    expect(errors.some((m) => m.includes("outside"))).toBe(true);
  });

  it("reports multiple unreachable rooms in a single call", () => {
    const level: Level = {
      startRoom: "start",
      startPosition: { col: 1, row: 1 },
      rooms: [
        makeRoom({ id: "start" }),
        makeRoom({ id: "orphan1" }),
        makeRoom({ id: "orphan2" }),
        makeRoom({ id: "orphan3" }),
      ],
    };
    const errors = errorMessages(validateLevel(level));
    expect(errors.filter((m) => m.includes("unreachable")).length).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// Warning: ghost dialogue ≥ 20 words
// ---------------------------------------------------------------------------

describe("validateLevel — warnings", () => {
  it("emits a warning when a ghost variant has ≥ 20 words", () => {
    const longText = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty";
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            {
              id: "ghost1",
              type: "ghost",
              position: { col: 3, row: 3 },
              characterId: "char_a",
              variants: [{ text: longText }],
            },
          ],
        }),
      ],
    });
    const warnings = warningMessages(validateLevel(level));
    expect(warnings.some((m) => m.includes("ghost1") && m.includes("20"))).toBe(true);
  });

  it("does NOT warn when a ghost variant has < 20 words", () => {
    const shortText = "one two three four five";
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            {
              id: "ghost1",
              type: "ghost",
              position: { col: 3, row: 3 },
              characterId: "char_a",
              variants: [{ text: shortText }],
            },
          ],
        }),
      ],
    });
    const warnings = warningMessages(validateLevel(level));
    expect(warnings.some((m) => m.includes("ghost1"))).toBe(false);
  });

  it("emits a warning when a note variant has ≥ 40 words", () => {
    const longText = Array(40).fill("word").join(" ");
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            {
              id: "note1",
              type: "note",
              position: { col: 2, row: 2 },
              variants: [{ text: longText }],
            },
          ],
        }),
      ],
    });
    const warnings = warningMessages(validateLevel(level));
    expect(warnings.some((m) => m.includes("note1") && m.includes("40"))).toBe(true);
  });

  it("emits a warning when a terminal variant has ≥ 40 words", () => {
    const longText = Array(40).fill("word").join(" ");
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            {
              id: "term1",
              type: "terminal",
              position: { col: 4, row: 4 },
              variants: [{ text: longText }],
            },
          ],
        }),
      ],
    });
    const warnings = warningMessages(validateLevel(level));
    expect(warnings.some((m) => m.includes("term1") && m.includes("40"))).toBe(true);
  });

  it("does NOT warn for a note with < 40 words", () => {
    const shortText = Array(10).fill("word").join(" ");
    const level = makeLevel({
      rooms: [
        makeRoom({
          id: "room1",
          objects: [
            {
              id: "note1",
              type: "note",
              position: { col: 2, row: 2 },
              variants: [{ text: shortText }],
            },
          ],
        }),
      ],
    });
    const warnings = warningMessages(validateLevel(level));
    expect(warnings.some((m) => m.includes("note1"))).toBe(false);
  });
});
