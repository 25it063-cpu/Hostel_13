// Wraith Engine — Inventory
// Pure inventory operations on GameState.  Pickup adds the item id to
// state.inventory AND to roomStates[roomId].removedObjectIds exactly once;
// the same item can never exist twice (Requirement 4.3) and the count can
// never go below zero (Requirement 4.4).  removeItem is only used for
// consumed item locks (Requirement 5.1, task 2).

import { Level, GameState, ItemObject } from "./types.js";

// ---------------------------------------------------------------------------
// hasItem
// ---------------------------------------------------------------------------

/** True when the player currently carries the item id. */
export function hasItem(state: GameState, itemId: string): boolean {
  return state.inventory.includes(itemId);
}

// ---------------------------------------------------------------------------
// pickup
// ---------------------------------------------------------------------------

/**
 * Pick up an item: add its id to the inventory and to the room's
 * removedObjectIds.  Idempotent — calling it twice for the same item in the
 * same room changes nothing (the object is no longer placed in the room, so
 * it cannot be picked up twice).  Returns a NEW state; never mutates the
 * input.  The inventory length is monotonically non-decreasing and can
 * never be negative (Requirement 4.4).
 */
export function pickup(
  state: GameState,
  roomId: string,
  itemId: string
): GameState {
  const roomState = state.roomStates[roomId] ?? {
    removedObjectIds: [],
    unlockedObjectIds: [],
  };

  const inInventory = state.inventory.includes(itemId);
  const alreadyRemoved = roomState.removedObjectIds.includes(itemId);

  // Already picked up: exactly-once guarantee (Requirement 4.3).
  if (inInventory && alreadyRemoved) {
    return state;
  }

  const nextRoomStates = {
    ...state.roomStates,
    [roomId]: {
      ...roomState,
      removedObjectIds: alreadyRemoved
        ? roomState.removedObjectIds
        : [...roomState.removedObjectIds, itemId],
    },
  };

  return {
    ...state,
    inventory: inInventory
      ? state.inventory
      : [...state.inventory, itemId],
    roomStates: nextRoomStates,
  };
}

// ---------------------------------------------------------------------------
// removeItem
// ---------------------------------------------------------------------------

/**
 * Remove an item id from the inventory (consumed item locks only).
 * Removing an id that is not carried is a no-op.  Never removes from
 * removedObjectIds — a consumed item does not reappear in its room.
 */
export function removeItem(state: GameState, itemId: string): GameState {
  const index = state.inventory.indexOf(itemId);
  if (index === -1) {
    return state;
  }
  return {
    ...state,
    inventory: [
      ...state.inventory.slice(0, index),
      ...state.inventory.slice(index + 1),
    ],
  };
}

// ---------------------------------------------------------------------------
// listInventory
// ---------------------------------------------------------------------------

/** One entry per carried item, with name and short description derived
 *  from the level data (Requirement 4.2). */
export type InventoryEntry = {
  itemId: string;
  name: string;
  description: string;
};

/**
 * Derive the inventory listing from the level and the current state.
 * Item ids without a matching level object (should not happen in a valid
 * level) fall back to the id itself as the name.
 */
export function listInventory(
  level: Level,
  state: GameState
): InventoryEntry[] {
  const itemsById = new Map<string, ItemObject>();
  for (const room of level.rooms) {
    for (const obj of room.objects) {
      if (obj.type === "item") {
        itemsById.set(obj.id, obj);
      }
    }
  }

  return state.inventory.map((itemId) => {
    const obj = itemsById.get(itemId);
    return {
      itemId,
      name: obj ? obj.name : itemId,
      description: obj ? obj.description : "",
    };
  });
}

