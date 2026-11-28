/**
 * Unit tests for the pure key-to-action mapping.
 *
 * Covers (task 5):
 *  - W/A/S/D and arrow keys map to the correct move directions
 *  - Unrecognised input returns undefined (no-op, Requirement 6.3)
 */

import { describe, expect, it } from "vitest";
import { mapKeyToAction } from "../input.js";

// ---------------------------------------------------------------------------
// WASD and arrow keys
// ---------------------------------------------------------------------------

describe("mapKeyToAction — movement keys", () => {
  it("maps W and ArrowUp to move north", () => {
    expect(mapKeyToAction("w")).toEqual({ type: "move", direction: "north" });
    expect(mapKeyToAction("W")).toEqual({ type: "move", direction: "north" });
    expect(mapKeyToAction("ArrowUp")).toEqual({
      type: "move",
      direction: "north",
    });
  });

  it("maps S and ArrowDown to move south", () => {
    expect(mapKeyToAction("s")).toEqual({ type: "move", direction: "south" });
    expect(mapKeyToAction("S")).toEqual({ type: "move", direction: "south" });
    expect(mapKeyToAction("ArrowDown")).toEqual({
      type: "move",
      direction: "south",
    });
  });

  it("maps A and ArrowLeft to move west", () => {
    expect(mapKeyToAction("a")).toEqual({ type: "move", direction: "west" });
    expect(mapKeyToAction("A")).toEqual({ type: "move", direction: "west" });
    expect(mapKeyToAction("ArrowLeft")).toEqual({
      type: "move",
      direction: "west",
    });
  });

  it("maps D and ArrowRight to move east", () => {
    expect(mapKeyToAction("d")).toEqual({ type: "move", direction: "east" });
    expect(mapKeyToAction("D")).toEqual({ type: "move", direction: "east" });
    expect(mapKeyToAction("ArrowRight")).toEqual({
      type: "move",
      direction: "east",
    });
  });
});

// ---------------------------------------------------------------------------
// Non-movement action keys
// ---------------------------------------------------------------------------

describe("mapKeyToAction — other action keys", () => {
  it("maps E and Enter to interact", () => {
    expect(mapKeyToAction("e")).toEqual({ type: "interact" });
    expect(mapKeyToAction("E")).toEqual({ type: "interact" });
    expect(mapKeyToAction("Enter")).toEqual({ type: "interact" });
  });

  it("maps I to open_inventory", () => {
    expect(mapKeyToAction("i")).toEqual({ type: "open_inventory" });
    expect(mapKeyToAction("I")).toEqual({ type: "open_inventory" });
  });

  it("does NOT map R/r to restart (restart is exposed via engine API and app menu only)", () => {
    expect(mapKeyToAction("r")).toBeUndefined();
    expect(mapKeyToAction("R")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Unrecognised input is a no-op (Requirement 6.3)
// ---------------------------------------------------------------------------

describe("mapKeyToAction — unknown keys", () => {
  it("returns undefined for unrecognised keys", () => {
    expect(mapKeyToAction("x")).toBeUndefined();
    expect(mapKeyToAction("X")).toBeUndefined();
    expect(mapKeyToAction("Q")).toBeUndefined();
    expect(mapKeyToAction(" ")).toBeUndefined();
    expect(mapKeyToAction("")).toBeUndefined();
    // R is not mapped — restart is app-menu only
    expect(mapKeyToAction("r")).toBeUndefined();
    expect(mapKeyToAction("R")).toBeUndefined();
  });

  it("returns undefined for keys that look like but are not movement keys", () => {
    expect(mapKeyToAction("Shift")).toBeUndefined();
    expect(mapKeyToAction("Control")).toBeUndefined();
    expect(mapKeyToAction("Escape")).toBeUndefined();
    expect(mapKeyToAction("Tab")).toBeUndefined();
    expect(mapKeyToAction("ww")).toBeUndefined();
  });
});
