/**
 * Tests for loadLevel() — Level_Loader
 *
 * Covers:
 *  - Unit tests: valid parse, each invalid shape rejects with a named error,
 *    optional-field round-trip.
 *  - Property 1: invalid levels are always rejected with a named error
 *    (Requirements 1.2, 1.3, 1.4, 1.6, 1.7)
 *  - Property 3: valid levels round-trip through the loader
 *    (Requirements 1.1, 1.8)
 */

import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { loadLevel } from "./loader.js";
import { LoadError, Level, Room, LevelObject } from "./types.js";

// ---------------------------------------------------------------------------
// Minimal valid level builder helpers
// ---------------------------------------------------------------------------

function minimalRoom(id: string, overrides: Partial<Room> = {}): object {
  return {
    id,
    width: 5,
    height: 5,
    walls: [],
    objects: [],
    entryPoints: [],
    ...overrides,
  };
}

function minimalLevel(overrides: Record<string, unknown> = {}): object {
  return {
    startRoom: "room1",
    startPosition: { col: 1, row: 1 },
    rooms: [minimalRoom("room1")],
    ...overrides,
  };
}

function stringify(obj: object): string {
  return JSON.stringify(obj);
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

describe("loadLevel — unit tests", () => {
  // -------------------------------------------------------------------------
  // Valid file parses
  // -------------------------------------------------------------------------

  it("parses a minimal valid level", () => {
    const level = loadLevel(stringify(minimalLevel()));
    expect(level.startRoom).toBe("room1");
    expect(level.startPosition).toEqual({ col: 1, row: 1 });
    expect(level.rooms).toHaveLength(1);
    expect(level.rooms[0].id).toBe("room1");
  });

  it("parses a level with the fileName parameter (no error expected)", () => {
    const level = loadLevel(stringify(minimalLevel()), "my-level.json");
    expect(level.startRoom).toBe("room1");
  });

  it("parses a multi-room level with exits", () => {
    const raw = {
      startRoom: "lobby",
      startPosition: { col: 1, row: 1 },
      rooms: [
        {
          id: "lobby",
          width: 5,
          height: 5,
          walls: [],
          objects: [
            {
              id: "door_to_east",
              type: "door",
              position: { col: 4, row: 2 },
              targetRoom: "east",
              targetEntryPoint: "from_lobby",
            },
          ],
          entryPoints: [{ name: "from_east", position: { col: 0, row: 2 } }],
        },
        {
          id: "east",
          width: 5,
          height: 5,
          walls: [],
          objects: [
            {
              id: "door_to_lobby",
              type: "door",
              position: { col: 0, row: 2 },
              targetRoom: "lobby",
              targetEntryPoint: "from_east",
            },
          ],
          entryPoints: [{ name: "from_lobby", position: { col: 1, row: 2 } }],
        },
      ],
    };
    const level = loadLevel(stringify(raw));
    expect(level.rooms).toHaveLength(2);
    expect(level.rooms[0].objects[0]).toMatchObject({
      type: "door",
      targetRoom: "east",
      targetEntryPoint: "from_lobby",
    });
  });

  it("parses a level with all object types", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 10,
          height: 10,
          walls: [{ col: 0, row: 0 }],
          entryPoints: [],
          objects: [
            { id: "item1", type: "item", position: { col: 1, row: 1 }, name: "Key", description: "A key" },
            { id: "door1", type: "door", position: { col: 2, row: 1 } },
            { id: "term1", type: "terminal", position: { col: 3, row: 1 }, variants: [{ text: "Hello" }] },
            { id: "note1", type: "note", position: { col: 4, row: 1 }, variants: [{ text: "Note text" }] },
            { id: "ghost1", type: "ghost", position: { col: 5, row: 1 }, characterId: "char_a", variants: [{ text: "Boo" }] },
          ],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    expect(level.rooms[0].objects).toHaveLength(5);
  });

  // -------------------------------------------------------------------------
  // Optional fields preserved without acting on them
  // -------------------------------------------------------------------------

  it("preserves introLines, winTextLines and hudObjectives", () => {
    const raw = minimalLevel({
      introLines: ["Welcome", "to the game"],
      winTextLines: ["You win!"],
      hudObjectives: [{ text: "Find the key" }],
    });
    const level = loadLevel(stringify(raw));
    expect(level.introLines).toEqual(["Welcome", "to the game"]);
    expect(level.winTextLines).toEqual(["You win!"]);
    expect(level.hudObjectives).toHaveLength(1);
    expect(level.hudObjectives![0].text).toBe("Find the key");
  });

  it("preserves room entryText", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 5,
          height: 5,
          walls: [],
          objects: [],
          entryPoints: [],
          entryText: [{ text: "You enter a dark room" }],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    expect(level.rooms[0].entryText).toHaveLength(1);
    expect(level.rooms[0].entryText![0].text).toBe("You enter a dark room");
  });

  it("preserves object lock field without acting on it", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 5,
          height: 5,
          walls: [],
          entryPoints: [],
          objects: [
            {
              id: "locked_door",
              type: "door",
              position: { col: 1, row: 1 },
              lock: {
                type: "item",
                requiredItemId: "key1",
                lockedMessage: "It's locked",
              },
            },
          ],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    const door = level.rooms[0].objects[0];
    expect(door.type).toBe("door");
    if (door.type === "door") {
      expect(door.lock).toBeDefined();
      expect(door.lock!.type).toBe("item");
    }
  });

  it("preserves variants with conditions and setFlags", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 5,
          height: 5,
          walls: [],
          entryPoints: [],
          objects: [
            {
              id: "term1",
              type: "terminal",
              position: { col: 1, row: 1 },
              variants: [
                {
                  conditions: [{ flag: "met_ghost", set: true }],
                  text: "You remember the ghost",
                  setFlags: ["recalled_ghost"],
                },
                { text: "Default text" },
              ],
            },
          ],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    const term = level.rooms[0].objects[0];
    expect(term.type).toBe("terminal");
    if (term.type === "terminal") {
      expect(term.variants).toHaveLength(2);
      expect(term.variants[0].conditions).toHaveLength(1);
      expect(term.variants[0].setFlags).toEqual(["recalled_ghost"]);
    }
  });

  it("preserves winExit on a door object", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 5,
          height: 5,
          walls: [],
          entryPoints: [],
          objects: [
            {
              id: "exit_door",
              type: "door",
              position: { col: 1, row: 1 },
              winExit: true,
            },
          ],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    const door = level.rooms[0].objects[0];
    expect(door.type).toBe("door");
    if (door.type === "door") {
      expect(door.winExit).toBe(true);
    }
  });

  it("alcove door (no targetRoom) loads without error", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1",
          width: 5,
          height: 5,
          walls: [],
          entryPoints: [],
          objects: [
            { id: "alcove_door", type: "door", position: { col: 1, row: 1 } },
          ],
        },
      ],
    });
    const level = loadLevel(stringify(raw));
    const door = level.rooms[0].objects[0];
    expect(door.type).toBe("door");
    if (door.type === "door") {
      expect(door.targetRoom).toBeUndefined();
    }
  });

  // -------------------------------------------------------------------------
  // Invalid JSON / empty file
  // -------------------------------------------------------------------------

  it("rejects empty string with named error", () => {
    expect(() => loadLevel("", "empty.json")).toThrow(LoadError);
    expect(() => loadLevel("", "empty.json")).toThrow(/"empty\.json": not valid JSON/);
  });

  it("rejects whitespace-only string with named error", () => {
    expect(() => loadLevel("   ", "ws.json")).toThrow(LoadError);
    expect(() => loadLevel("   ", "ws.json")).toThrow(/"ws\.json": not valid JSON/);
  });

  it("rejects invalid JSON with named error", () => {
    expect(() => loadLevel("{not json}", "bad.json")).toThrow(LoadError);
    expect(() => loadLevel("{not json}", "bad.json")).toThrow(/"bad\.json": not valid JSON/);
  });

  it("includes file name when provided in invalid JSON error", () => {
    try {
      loadLevel("{{", "myfile.json");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LoadError);
      expect((e as LoadError).message).toContain("myfile.json");
    }
  });

  it("uses <unknown> when no file name provided for invalid JSON", () => {
    expect(() => loadLevel("{bad}")).toThrow(/"<unknown>": not valid JSON/);
  });

  // -------------------------------------------------------------------------
  // Missing required fields
  // -------------------------------------------------------------------------

  it("rejects missing startRoom (null startRoom triggers start error)", () => {
    const raw = { ...minimalLevel(), startRoom: undefined };
    // JSON.stringify drops undefined — so startRoom won't appear
    const json = stringify({ startPosition: { col: 1, row: 1 }, rooms: [minimalRoom("room1")] });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
  });

  it("rejects missing startPosition", () => {
    const json = stringify({ startRoom: "room1", rooms: [minimalRoom("room1")] });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
    expect(() => loadLevel(json, "level.json")).toThrow(/startRoom|startPosition/);
  });

  it("rejects missing rooms field", () => {
    const json = stringify({ startRoom: "room1", startPosition: { col: 0, row: 0 } });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
    expect(() => loadLevel(json, "level.json")).toThrow(/rooms/);
  });

  it("rejects empty rooms array", () => {
    const json = stringify({ startRoom: "room1", startPosition: { col: 0, row: 0 }, rooms: [] });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
  });

  it("rejects missing room id", () => {
    const raw = {
      startRoom: "room1",
      startPosition: { col: 0, row: 0 },
      rooms: [{ width: 5, height: 5, walls: [], objects: [], entryPoints: [] }],
    };
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
  });

  it("rejects missing room width", () => {
    const raw = minimalLevel({
      rooms: [{ id: "room1", height: 5, walls: [], objects: [], entryPoints: [] }],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/width/);
  });

  it("rejects missing room height", () => {
    const raw = minimalLevel({
      rooms: [{ id: "room1", width: 5, walls: [], objects: [], entryPoints: [] }],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/height/);
  });

  it("rejects item without name", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [{ id: "item1", type: "item", position: { col: 1, row: 1 }, description: "A key" }],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/name/);
  });

  it("rejects item without description", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [{ id: "item1", type: "item", position: { col: 1, row: 1 }, name: "Key" }],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/description/);
  });

  it("rejects ghost without characterId", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [{ id: "g1", type: "ghost", position: { col: 1, row: 1 }, variants: [{ text: "Hi" }] }],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/characterId/);
  });

  // -------------------------------------------------------------------------
  // Unknown object type
  // -------------------------------------------------------------------------

  it("rejects unknown object type", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [{ id: "obj1", type: "alien", position: { col: 1, row: 1 } }],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    const err = (() => {
      try { loadLevel(stringify(raw), "level.json"); }
      catch (e) { return e as LoadError; }
    })();
    expect(err!.message).toMatch(/"room1": object "obj1" has unknown type "alien"/);
  });

  // -------------------------------------------------------------------------
  // Duplicate object IDs
  // -------------------------------------------------------------------------

  it("rejects duplicate object id within a room", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [
            { id: "dup", type: "item", position: { col: 1, row: 1 }, name: "A", description: "B" },
            { id: "dup", type: "item", position: { col: 2, row: 1 }, name: "C", description: "D" },
          ],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/duplicate object id "dup"/);
  });

  it("rejects duplicate object id across rooms", () => {
    const raw = {
      startRoom: "room1",
      startPosition: { col: 1, row: 1 },
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [],
          entryPoints: [{ name: "from_room2", position: { col: 0, row: 0 } }],
          objects: [
            { id: "shared_id", type: "item", position: { col: 1, row: 1 }, name: "A", description: "B" },
            { id: "door1", type: "door", position: { col: 4, row: 2 }, targetRoom: "room2", targetEntryPoint: "from_room1" },
          ],
        },
        {
          id: "room2", width: 5, height: 5, walls: [],
          entryPoints: [{ name: "from_room1", position: { col: 1, row: 2 } }],
          objects: [
            { id: "shared_id", type: "item", position: { col: 2, row: 2 }, name: "C", description: "D" },
          ],
        },
      ],
    };
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/duplicate object id "shared_id"/);
  });

  // -------------------------------------------------------------------------
  // Exit target room missing
  // -------------------------------------------------------------------------

  it("rejects exit whose targetRoom does not exist", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [],
          entryPoints: [],
          objects: [
            { id: "d1", type: "door", position: { col: 1, row: 1 }, targetRoom: "ghost_room", targetEntryPoint: "from_room1" },
          ],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    const err = (() => {
      try { loadLevel(stringify(raw), "level.json"); }
      catch (e) { return e as LoadError; }
    })();
    expect(err!.message).toMatch(/"room1": exit "d1" targets unknown room "ghost_room"/);
  });

  // -------------------------------------------------------------------------
  // Exit target entry point missing
  // -------------------------------------------------------------------------

  it("rejects exit whose targetEntryPoint does not exist in the target room", () => {
    const raw = {
      startRoom: "room1",
      startPosition: { col: 1, row: 1 },
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [],
          entryPoints: [],
          objects: [
            { id: "d1", type: "door", position: { col: 1, row: 1 }, targetRoom: "room2", targetEntryPoint: "nonexistent_ep" },
          ],
        },
        { id: "room2", width: 5, height: 5, walls: [], entryPoints: [], objects: [] },
      ],
    };
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    const err = (() => {
      try { loadLevel(stringify(raw), "level.json"); }
      catch (e) { return e as LoadError; }
    })();
    expect(err!.message).toMatch(/"room1": exit "d1" targets unknown entry point "nonexistent_ep" in room "room2"/);
  });

  // -------------------------------------------------------------------------
  // Not exactly one startRoom / startPosition
  // -------------------------------------------------------------------------

  it("rejects when startRoom references a non-existent room", () => {
    const raw = {
      startRoom: "missing_room",
      startPosition: { col: 1, row: 1 },
      rooms: [minimalRoom("room1")],
    };
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(
      /must define exactly one startRoom and one startPosition/
    );
  });

  it("rejects when startRoom is missing (undefined becomes absent in JSON)", () => {
    const json = JSON.stringify({ startPosition: { col: 0, row: 0 }, rooms: [minimalRoom("room1")] });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
  });

  it("rejects when startPosition is missing", () => {
    const json = JSON.stringify({ startRoom: "room1", rooms: [minimalRoom("room1")] });
    expect(() => loadLevel(json, "level.json")).toThrow(LoadError);
  });

  // -------------------------------------------------------------------------
  // Terminal / note with empty variants
  // -------------------------------------------------------------------------

  it("rejects terminal with no variants", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [
            { id: "t1", type: "terminal", position: { col: 1, row: 1 }, variants: [] },
          ],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/variants/);
  });

  it("rejects note with no variants", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [
            { id: "n1", type: "note", position: { col: 1, row: 1 }, variants: [] },
          ],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/variants/);
  });

  it("rejects terminal with absent variants field", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [
            { id: "t1", type: "terminal", position: { col: 1, row: 1 } },
          ],
        },
      ],
    });
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(LoadError);
    expect(() => loadLevel(stringify(raw), "level.json")).toThrow(/variants/);
  });

  // -------------------------------------------------------------------------
  // Error names the file
  // -------------------------------------------------------------------------

  it("names the file in error messages for missing fields", () => {
    const json = stringify({ startRoom: "room1", startPosition: { col: 0, row: 0 }, rooms: [] });
    try {
      loadLevel(json, "my-level.json");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LoadError);
      expect((e as LoadError).message).toContain("my-level.json");
      expect((e as LoadError).file).toBe("my-level.json");
    }
  });

  it("names the room in duplicate-id error", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "room1", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [
            { id: "x", type: "item", position: { col: 1, row: 1 }, name: "A", description: "B" },
            { id: "x", type: "item", position: { col: 2, row: 1 }, name: "C", description: "D" },
          ],
        },
      ],
    });
    try {
      loadLevel(stringify(raw), "level.json");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LoadError);
      expect((e as LoadError).message).toContain("room1");
      expect((e as LoadError).message).toContain("x");
    }
  });

  it("names the room and object in unknown-type error", () => {
    const raw = minimalLevel({
      rooms: [
        {
          id: "myroom", width: 5, height: 5, walls: [], entryPoints: [],
          objects: [{ id: "obj99", type: "spaceship", position: { col: 1, row: 1 } }],
        },
      ],
    });
    try {
      loadLevel(stringify(raw), "level.json");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(LoadError);
      expect((e as LoadError).message).toContain("myroom");
      expect((e as LoadError).message).toContain("obj99");
      expect((e as LoadError).message).toContain("spaceship");
    }
  });
});

// ---------------------------------------------------------------------------
// fast-check generators
// ---------------------------------------------------------------------------

/** Generate a valid non-empty room id. */
const arbRoomId = fc.stringMatching(/^[a-z][a-z0-9_]{0,15}$/).filter(s => s.length > 0);

/** Generate a valid tile. */
const arbTile = (width: number, height: number) =>
  fc.record({ col: fc.integer({ min: 0, max: width - 1 }), row: fc.integer({ min: 0, max: height - 1 }) });

/** Generate a minimal valid room with no objects/entryPoints (safe for round-trip). */
const arbMinimalRoom = arbRoomId.map((id) => ({
  id,
  width: 5,
  height: 5,
  walls: [],
  objects: [],
  entryPoints: [],
}));

/** Generate a valid minimal level with one room. */
const arbValidLevel = arbRoomId.chain((roomId) =>
  fc.record({
    startRoom: fc.constant(roomId),
    startPosition: arbTile(5, 5),
    rooms: fc.constant([{ id: roomId, width: 5, height: 5, walls: [], objects: [], entryPoints: [] }]),
  })
);

/** Generate a valid level with optional fields. */
const arbValidLevelWithOptionals = arbRoomId.chain((roomId) =>
  fc.record({
    startRoom: fc.constant(roomId),
    startPosition: arbTile(5, 5),
    rooms: fc.constant([{
      id: roomId,
      width: 5,
      height: 5,
      walls: [],
      objects: [],
      entryPoints: [],
    }]),
    introLines: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 1, maxLength: 3 }), { nil: undefined }),
    winTextLines: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 1, maxLength: 3 }), { nil: undefined }),
    hudObjectives: fc.option(
      fc.array(fc.record({ text: fc.string({ minLength: 1, maxLength: 20 }) }), { minLength: 1, maxLength: 2 }),
      { nil: undefined }
    ),
  })
);

// ---------------------------------------------------------------------------
// Property 1: Invalid levels are always rejected with a named error
// Feature: engine-world, Property 1: invalid levels rejected with named error
// ---------------------------------------------------------------------------

describe("Property 1: invalid levels are always rejected with a named error", () => {
  /**
   * Validates: Requirements 1.2, 1.3, 1.4, 1.6, 1.7
   */

  it("missing startRoom always throws LoadError naming the problem", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbValidLevel,
        (level) => {
          const { startRoom: _omit, ...withoutStart } = level as any;
          const json = JSON.stringify(withoutStart);
          let threw = false;
          try {
            loadLevel(json, "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message.length).toBeGreaterThan(0);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("missing startPosition always throws LoadError", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbValidLevel,
        (level) => {
          const { startPosition: _omit, ...withoutPos } = level as any;
          const json = JSON.stringify(withoutPos);
          let threw = false;
          try {
            loadLevel(json, "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("non-JSON text always throws LoadError", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter(s => {
          try { JSON.parse(s); return false; } catch { return true; }
        }),
        (invalidJson) => {
          let threw = false;
          try {
            loadLevel(invalidJson, "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toMatch(/not valid JSON/);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("unknown object type always throws LoadError naming the room and type", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    const unknownTypes = ["weapon", "trap", "vehicle", "alien", "magic", "npc", "chest"];
    fc.assert(
      fc.property(
        arbRoomId,
        fc.stringMatching(/^[a-z][a-z0-9]{2,8}$/),
        fc.constantFrom(...unknownTypes),
        (roomId, objId, badType) => {
          const raw = {
            startRoom: roomId,
            startPosition: { col: 1, row: 1 },
            rooms: [{
              id: roomId, width: 5, height: 5, walls: [], entryPoints: [],
              objects: [{ id: objId, type: badType, position: { col: 1, row: 1 } }],
            }],
          };
          let threw = false;
          try {
            loadLevel(JSON.stringify(raw), "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toContain(roomId);
            expect((e as LoadError).message).toContain(objId);
            expect((e as LoadError).message).toContain(badType);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("duplicate object id always throws LoadError naming the id and room", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbRoomId,
        fc.stringMatching(/^[a-z][a-z0-9]{2,8}$/),
        (roomId, dupId) => {
          const raw = {
            startRoom: roomId,
            startPosition: { col: 1, row: 1 },
            rooms: [{
              id: roomId, width: 5, height: 5, walls: [], entryPoints: [],
              objects: [
                { id: dupId, type: "item", position: { col: 1, row: 1 }, name: "A", description: "B" },
                { id: dupId, type: "item", position: { col: 2, row: 1 }, name: "C", description: "D" },
              ],
            }],
          };
          let threw = false;
          try {
            loadLevel(JSON.stringify(raw), "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toContain(dupId);
            expect((e as LoadError).message).toContain(roomId);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("exit targeting non-existent room always throws LoadError naming the exit and room", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbRoomId,
        fc.stringMatching(/^[a-z][a-z0-9]{2,8}$/),
        (roomId, doorId) => {
          const fakeTargetRoom = "nonexistent_" + roomId;
          const raw = {
            startRoom: roomId,
            startPosition: { col: 1, row: 1 },
            rooms: [{
              id: roomId, width: 5, height: 5, walls: [], entryPoints: [],
              objects: [
                { id: doorId, type: "door", position: { col: 1, row: 1 }, targetRoom: fakeTargetRoom, targetEntryPoint: "ep1" },
              ],
            }],
          };
          let threw = false;
          try {
            loadLevel(JSON.stringify(raw), "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toContain(doorId);
            expect((e as LoadError).message).toContain(fakeTargetRoom);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("exit targeting non-existent entry point always throws LoadError naming the entry point", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbRoomId,
        fc.stringMatching(/^[a-z][a-z0-9]{2,8}$/),
        fc.stringMatching(/^[a-z][a-z0-9]{2,8}$/),
        (room1Id, room2Id, doorId) => {
          fc.pre(room1Id !== room2Id);
          const fakeEp = "nonexistent_ep";
          const raw = {
            startRoom: room1Id,
            startPosition: { col: 1, row: 1 },
            rooms: [
              {
                id: room1Id, width: 5, height: 5, walls: [], entryPoints: [],
                objects: [
                  { id: doorId, type: "door", position: { col: 1, row: 1 }, targetRoom: room2Id, targetEntryPoint: fakeEp },
                ],
              },
              { id: room2Id, width: 5, height: 5, walls: [], entryPoints: [], objects: [] },
            ],
          };
          let threw = false;
          try {
            loadLevel(JSON.stringify(raw), "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toContain(fakeEp);
            expect((e as LoadError).message).toContain(room2Id);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("startRoom pointing to nonexistent room throws start-related LoadError", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        arbRoomId,
        (roomId) => {
          const fakeStart = "missing_" + roomId;
          const raw = {
            startRoom: fakeStart,
            startPosition: { col: 1, row: 1 },
            rooms: [{ id: roomId, width: 5, height: 5, walls: [], objects: [], entryPoints: [] }],
          };
          let threw = false;
          try {
            loadLevel(JSON.stringify(raw), "test.json");
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toMatch(/startRoom|startPosition/);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("empty string always throws LoadError with 'not valid JSON'", () => {
    // Feature: engine-world, Property 1: invalid levels rejected with named error
    fc.assert(
      fc.property(
        fc.constantFrom("test.json", "my-level.json", "level.json", "foo.json"),
        (fileName) => {
          let threw = false;
          try {
            loadLevel("", fileName);
          } catch (e) {
            threw = true;
            expect(e).toBeInstanceOf(LoadError);
            expect((e as LoadError).message).toMatch(/not valid JSON/);
            expect((e as LoadError).message).toContain(fileName);
          }
          expect(threw).toBe(true);
        }
      ),
      { numRuns: 50 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 3: Valid levels round-trip through the loader
// Feature: engine-world, Property 3: valid levels round-trip through the loader
// ---------------------------------------------------------------------------

describe("Property 3: valid levels round-trip through the loader", () => {
  /**
   * Validates: Requirements 1.1, 1.8
   */

  it("valid minimal levels always parse without error", () => {
    // Feature: engine-world, Property 3: valid levels round-trip through the loader
    fc.assert(
      fc.property(
        arbValidLevel,
        (level) => {
          const result = loadLevel(JSON.stringify(level), "test.json");
          expect(result.startRoom).toBe(level.startRoom);
          expect(result.startPosition).toEqual(level.startPosition);
          expect(result.rooms).toHaveLength(level.rooms.length);
          expect(result.rooms[0].id).toBe(level.rooms[0].id);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("optional fields are preserved exactly when present", () => {
    // Feature: engine-world, Property 3: valid levels round-trip through the loader
    fc.assert(
      fc.property(
        arbValidLevelWithOptionals,
        (level) => {
          const result = loadLevel(JSON.stringify(level), "test.json");
          // Intro lines
          if (level.introLines !== undefined) {
            expect(result.introLines).toEqual(level.introLines);
          } else {
            expect(result.introLines).toBeUndefined();
          }
          // Win text lines
          if (level.winTextLines !== undefined) {
            expect(result.winTextLines).toEqual(level.winTextLines);
          } else {
            expect(result.winTextLines).toBeUndefined();
          }
          // Hud objectives
          if (level.hudObjectives !== undefined) {
            expect(result.hudObjectives).toHaveLength(level.hudObjectives.length);
            level.hudObjectives.forEach((obj: any, i: number) => {
              expect(result.hudObjectives![i].text).toBe(obj.text);
            });
          } else {
            expect(result.hudObjectives).toBeUndefined();
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it("valid level JSON always produces a level with the right startRoom", () => {
    // Feature: engine-world, Property 3: valid levels round-trip through the loader
    fc.assert(
      fc.property(
        arbValidLevel,
        (level) => {
          const result = loadLevel(JSON.stringify(level));
          expect(result.startRoom).toBe(level.startRoom);
          return true;
        }
      ),
      { numRuns: 100 }
    );
  });

  it("room IDs are preserved exactly after loading", () => {
    // Feature: engine-world, Property 3: valid levels round-trip through the loader
    fc.assert(
      fc.property(
        arbValidLevel,
        (level) => {
          const result = loadLevel(JSON.stringify(level));
          const inputIds = level.rooms.map((r: any) => r.id);
          const outputIds = result.rooms.map((r) => r.id);
          expect(outputIds).toEqual(inputIds);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("walls are preserved after loading", () => {
    // Feature: engine-world, Property 3: valid levels round-trip through the loader
    fc.assert(
      fc.property(
        arbRoomId.chain((roomId) =>
          fc.record({
            startRoom: fc.constant(roomId),
            startPosition: fc.constant({ col: 1, row: 1 }),
            rooms: fc.constant([{
              id: roomId,
              width: 5,
              height: 5,
              walls: [{ col: 0, row: 0 }, { col: 4, row: 4 }],
              objects: [],
              entryPoints: [],
            }]),
          })
        ),
        (level) => {
          const result = loadLevel(JSON.stringify(level));
          expect(result.rooms[0].walls).toEqual([{ col: 0, row: 0 }, { col: 4, row: 4 }]);
        }
      ),
      { numRuns: 100 }
    );
  });
});
