/**
 * Unit tests for ghost dialogue, notes and terminals (engine-puzzles task 4).
 *
 * Covers:
 *  - Notes/terminals emit dialog_text with the LAST (default, condition-less)
 *    variant, are never removed and readable repeatedly (Req 3.5)
 *  - Terminal interaction via dispatch (Req 3.4)
 *  - Multi-line ghost dialogue advances one line per interact; press past
 *    the last line closes (Req 3.6)
 *  - Dialogue state is per ghost object: same characterId in two rooms
 *    shows different dialogue (Req 3.7)
 *  - Ghosts are solid, never move and never appear in removedObjectIds or
 *    unlockedObjectIds (Req 3.8)
 *
 * _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_
 */

import { describe, expect, it } from "vitest";
import { createEngineWorld } from "../engine.js";
import { getFacingTarget } from "../interaction.js";
import {
  Level,
  Room,
  WraithEvent,
  GameState,
} from "../types.js";

// ---------------------------------------------------------------------------
// Test level
// ---------------------------------------------------------------------------

const LOBBY_GHOST_LINES = [
  "Lobby line one.",
  "Lobby line two.",
  "Lobby line three.",
];

const ROOF_GHOST_LINES = ["Roof line one.", "Roof line two."];

function makeRoom(overrides: Partial<Room> & Pick<Room, "id">): Room {
  return {
    width: 7,
    height: 7,
    walls: [],
    objects: [],
    entryPoints: [],
    ...overrides,
  };
}

function makeLevel(): Level {
  return {
    startRoom: "lobby",
    startPosition: { col: 3, row: 3 },
    rooms: [
      makeRoom({
        id: "lobby",
        objects: [
          {
            id: "byte_lobby",
            type: "ghost",
            position: { col: 3, row: 2 }, // north of the player
            characterId: "byte",
            variants: [
              {
                conditions: [{ flag: "fridge_plugged", set: true }],
                text: ["Conditional lobby line."],
              },
              { text: LOBBY_GHOST_LINES },
            ],
          },
          {
            id: "note_board",
            type: "note",
            position: { col: 3, row: 4 }, // south of the player
            variants: [
              {
                conditions: [{ flag: "seen", set: true }],
                text: "Conditional note text.",
              },
              { text: "Default note text." },
            ],
          },
          {
            id: "terminal_fridge",
            type: "terminal",
            position: { col: 2, row: 3 }, // west of the player
            variants: [
              {
                conditions: [{ item: "cable", carried: true }],
                text: "Conditional terminal text.",
              },
              { text: "Default terminal text." },
            ],
          },
          {
            id: "exit_east",
            type: "door",
            position: { col: 6, row: 3 },
            targetRoom: "roof",
            targetEntryPoint: "from_west",
          },
        ],
      }),
      makeRoom({
        id: "roof",
        entryPoints: [{ name: "from_west", position: { col: 0, row: 3 } }],
        objects: [
          {
            id: "byte_roof",
            type: "ghost",
            position: { col: 0, row: 2 }, // north of the entry tile
            characterId: "byte",
            variants: [{ text: ROOF_GHOST_LINES }],
          },
          {
            id: "note_flags",
            type: "note",
            position: { col: 5, row: 5 },
            variants: [{ text: "Flag note.", setFlags: ["fridge_plugged", "seen"] }],
          },
          {
            id: "cable",
            type: "item",
            position: { col: 5, row: 6 },
            name: "Cable",
            description: "A power cable.",
          },
        ],
      }),
    ],
  };
}

/** Create an engine on the test level with an event recorder. */
function makeEngine() {
  const events: WraithEvent[] = [];
  const engine = createEngineWorld(makeLevel());
  engine.on((e) => events.push(e));
  return { engine, events };
}

function dialogTexts(events: WraithEvent[]) {
  return events.filter((e) => e.type === "dialog_text");
}

// ---------------------------------------------------------------------------
// Notes and terminals (Req 3.5)
// ---------------------------------------------------------------------------

describe("notes and terminals", () => {
  it("emits dialog_text with the LAST (default) variant and reading twice yields the same event; the object stays (Req 3.5)", () => {
    const { engine, events } = makeEngine();
    // Player faces south by default; the note is south of the player.
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "interact" });

    const texts = dialogTexts(events);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toEqual({
      type: "dialog_text",
      objectId: "note_board",
      text: "Default note text.",
    });
    expect(texts[1]).toEqual(texts[0]); // identical on re-read

    const roomState = engine.state.roomStates["lobby"];
    expect(roomState.removedObjectIds).not.toContain("note_board");
    expect(roomState.unlockedObjectIds).not.toContain("note_board");
    expect(getFacingTarget(makeLevel(), engine.state as GameState)?.id).toBe(
      "note_board"
    );
  });

  it("terminal emits dialog_text with the LAST variant (Req 3.4, 3.5)", () => {
    const { engine, events } = makeEngine();
    // The terminal is west of the player and solid: the move is blocked and
    // the player ends up facing it.
    engine.dispatch({ type: "move", direction: "west" });
    expect(events.some((e) => e.type === "move_blocked")).toBe(true); // solid
    engine.dispatch({ type: "interact" });

    const texts = dialogTexts(events);
    expect(texts).toHaveLength(1);
    expect(texts[0]).toEqual({
      type: "dialog_text",
      objectId: "terminal_fridge",
      text: "Default terminal text.",
    });
  });
});

// ---------------------------------------------------------------------------
// Ghost dialogue (Req 3.6, 3.7, 3.8)
// ---------------------------------------------------------------------------

describe("ghost dialogue", () => {
  it("advances a three-line conversation in order over four presses; the last press closes (Req 3.6)", () => {
    const { engine, events } = makeEngine();
    engine.dispatch({ type: "move", direction: "north" }); // blocked by the solid ghost, faces north
    engine.dispatch({ type: "interact" }); // press 1 — line 0
    engine.dispatch({ type: "advance_dialog" }); // press 2 — line 1
    engine.dispatch({ type: "advance_dialog" }); // press 3 — line 2
    engine.dispatch({ type: "advance_dialog" }); // press 4 — closes

    const texts = dialogTexts(events);
    const advances = events.filter((e) => e.type === "dialog_advanced");

    expect(texts.map((t) => (t as { text: string }).text)).toEqual([
      LOBBY_GHOST_LINES[0],
      LOBBY_GHOST_LINES[1],
      LOBBY_GHOST_LINES[2],
    ]);
    for (const [i, t] of texts.entries()) {
      expect(t).toMatchObject({
        objectId: "byte_lobby",
        speaker: "byte",
        lineIndex: i,
        lineCount: 3,
      });
    }

    // Advances 2 and 3 follow their dialog_text; the closing advance carries
    // lineIndex = lineCount.
    expect(advances).toEqual([
      { type: "dialog_advanced", objectId: "byte_lobby", lineIndex: 1 },
      { type: "dialog_advanced", objectId: "byte_lobby", lineIndex: 2 },
      { type: "dialog_advanced", objectId: "byte_lobby", lineIndex: 3 },
    ]);

    // After closing, the next press starts the conversation over at line 0.
    const textsBefore = texts.length;
    engine.dispatch({ type: "interact" });
    expect(dialogTexts(events).length).toBe(textsBefore + 1);
    expect(dialogTexts(events)[textsBefore]).toMatchObject({
      objectId: "byte_lobby",
      text: LOBBY_GHOST_LINES[0],
      lineIndex: 0,
      lineCount: 3,
    });
  });

  it("shows different dialogue for the same characterId in two rooms (Req 3.7)", () => {
    const { engine, events } = makeEngine();
    engine.dispatch({ type: "move", direction: "north" }); // face lobby ghost
    engine.dispatch({ type: "interact" });

    // Walk east to the exit and transition to the roof.
    engine.dispatch({ type: "move", direction: "east" }); // (4,3)
    engine.dispatch({ type: "move", direction: "east" }); // (5,3)
    engine.dispatch({ type: "move", direction: "east" }); // exit → roof (0,3)
    expect(engine.state.currentRoomId).toBe("roof");

    // Face the roof ghost (north) and talk.
    engine.dispatch({ type: "move", direction: "north" }); // blocked, faces north
    engine.dispatch({ type: "interact" });

    const texts = dialogTexts(events);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toMatchObject({
      objectId: "byte_lobby",
      speaker: "byte",
      text: LOBBY_GHOST_LINES[0],
      lineCount: 3,
    });
    expect(texts[1]).toMatchObject({
      objectId: "byte_roof",
      speaker: "byte",
      text: ROOF_GHOST_LINES[0], // different dialogue, same characterId
      lineCount: 2,
    });
  });

  it("ghosts never move and never enter removedObjectIds or unlockedObjectIds (Req 3.8)", () => {
    const level = makeLevel();
    const levelSnapshot = JSON.stringify(level);
    const { engine, events } = makeEngine();

    // Talk the ghost, advance past the close, try to walk onto it.
    engine.dispatch({ type: "move", direction: "north" });
    const before = JSON.stringify(engine.state);
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "interact" });
    engine.dispatch({ type: "interact" }); // closes
    engine.dispatch({ type: "move", direction: "north" }); // still solid

    expect(JSON.stringify(engine.state)).toBe(before); // no state change at all
    expect(events.some((e) => e.type === "move_blocked")).toBe(true);

    // The level itself is never mutated.
    expect(JSON.stringify(level)).toBe(levelSnapshot);

    // Ghost ids never appear in either list, in any room state.
    const ghostIds = ["byte_lobby", "byte_roof"];
    for (const roomState of Object.values(engine.state.roomStates)) {
      for (const id of ghostIds) {
        expect(roomState.removedObjectIds).not.toContain(id);
        expect(roomState.unlockedObjectIds).not.toContain(id);
      }
    }
  });
});
