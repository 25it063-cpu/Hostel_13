// Wraith Engine — Input mapping
// Pure key-to-action mapping with no DOM listeners.
// The app owns keyboard event listeners; the engine only receives normalised
// InputAction values (Requirement 6.1, 6.2, 6.3).

import { InputAction } from "./types.js";

/** Map a raw key string (e.g. from KeyboardEvent.key) to an InputAction.
 *  Returns undefined for unrecognised keys — no state change occurs (Req 6.3). */
export function mapKeyToAction(key: string): InputAction | undefined {
  switch (key) {
    case "w":
    case "W":
    case "ArrowUp":
      return { type: "move", direction: "north" };

    case "s":
    case "S":
    case "ArrowDown":
      return { type: "move", direction: "south" };

    case "d":
    case "D":
    case "ArrowRight":
      return { type: "move", direction: "east" };

    case "a":
    case "A":
    case "ArrowLeft":
      return { type: "move", direction: "west" };

    case "e":
    case "E":
    case "Enter":
      return { type: "interact" };

    case "i":
    case "I":
      return { type: "open_inventory" };

    case "r":
    case "R":
      return { type: "restart" };

    default:
      return undefined;
  }
}
