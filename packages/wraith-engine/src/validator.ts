// Wraith Engine — Structural Validator
// Runs all structural checks on a parsed Level and returns every finding.
// Never throws; always collects all findings before returning (Requirement 2.6).

import {
  Level,
  Room,
  LevelObject,
  Tile,
  ValidationFinding,
  DoorObject,
  NoteObject,
  TerminalObject,
  GhostObject,
  TextVariant,
} from "./types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tileKey(t: Tile): string {
  return `${t.col},${t.row}`;
}

function inBounds(t: Tile, width: number, height: number): boolean {
  return (
    t.col >= 0 &&
    t.col < width &&
    t.row >= 0 &&
    t.row < height
  );
}

function isWall(t: Tile, walls: Tile[]): boolean {
  return walls.some((w) => w.col === t.col && w.row === t.row);
}

/** Count the words in a string or array of strings. */
function wordCount(text: string | string[]): number {
  const full = Array.isArray(text) ? text.join(" ") : text;
  return full.trim().split(/\s+/).filter((w) => w.length > 0).length;
}

// ---------------------------------------------------------------------------
// Individual check functions — each pushes 0..N findings and returns
// ---------------------------------------------------------------------------

/** Check 1: start position is walkable (in-bounds, not a wall, not solid obj). */
function checkStartPosition(level: Level, findings: ValidationFinding[]): void {
  const startRoom = level.rooms.find((r) => r.id === level.startRoom);
  if (!startRoom) {
    // The loader should have caught this, but be defensive.
    findings.push({
      severity: "error",
      message: `start room "${level.startRoom}" does not exist`,
    });
    return;
  }

  const sp = level.startPosition;

  if (!inBounds(sp, startRoom.width, startRoom.height)) {
    findings.push({
      severity: "error",
      message: `start position (${sp.col},${sp.row}) is outside the grid of room "${startRoom.id}"`,
      roomId: startRoom.id,
    });
    return; // further checks on start position are moot
  }

  if (isWall(sp, startRoom.walls)) {
    findings.push({
      severity: "error",
      message: `start position (${sp.col},${sp.row}) is on a wall in room "${startRoom.id}"`,
      roomId: startRoom.id,
    });
  }

  // Solid object at start position
  for (const obj of startRoom.objects) {
    if (obj.position.col === sp.col && obj.position.row === sp.row) {
      if (isSolidObject(obj)) {
        findings.push({
          severity: "error",
          message: `start position (${sp.col},${sp.row}) is occupied by solid object "${obj.id}" in room "${startRoom.id}"`,
          roomId: startRoom.id,
          objectId: obj.id,
        });
      }
    }
  }
}

/** Returns true if an object blocks movement (locked door or non-door). */
function isSolidObject(obj: LevelObject): boolean {
  if (obj.type === "door") {
    // A door is solid only when it has a lock (engine-puzzles activates it;
    // but the validator doesn't know unlockedObjectIds, so treat locked doors
    // as solid for walkability purposes). A door with no lock is walkable.
    return obj.lock !== undefined;
  }
  // All other object types are solid.
  return true;
}

/** Check 2: every object inside its room grid. */
function checkObjectBounds(room: Room, findings: ValidationFinding[]): void {
  for (const obj of room.objects) {
    if (!inBounds(obj.position, room.width, room.height)) {
      findings.push({
        severity: "error",
        message: `object "${obj.id}" at (${obj.position.col},${obj.position.row}) is outside the grid of room "${room.id}"`,
        roomId: room.id,
        objectId: obj.id,
      });
    }
  }
}

/** Check 3: every exit inside its room grid and not on a wall;
 *           every entry point inside its room grid and not on a wall. */
function checkExitsAndEntryPointsOnWall(room: Room, findings: ValidationFinding[]): void {
  // Exits are door objects with targetRoom
  for (const obj of room.objects) {
    if (obj.type === "door") {
      if (!inBounds(obj.position, room.width, room.height)) {
        // Already caught by checkObjectBounds — skip to avoid duplicate messages.
        continue;
      }
      if (isWall(obj.position, room.walls)) {
        findings.push({
          severity: "error",
          message: `exit/door "${obj.id}" at (${obj.position.col},${obj.position.row}) is on a wall in room "${room.id}"`,
          roomId: room.id,
          objectId: obj.id,
        });
      }
    }
  }

  for (const ep of room.entryPoints) {
    if (!inBounds(ep.position, room.width, room.height)) {
      findings.push({
        severity: "error",
        message: `entry point "${ep.name}" at (${ep.position.col},${ep.position.row}) is outside the grid of room "${room.id}"`,
        roomId: room.id,
      });
    } else if (isWall(ep.position, room.walls)) {
      findings.push({
        severity: "error",
        message: `entry point "${ep.name}" at (${ep.position.col},${ep.position.row}) is on a wall in room "${room.id}"`,
        roomId: room.id,
      });
    }
  }
}

/** Check 4a: no two objects in the same room on the same tile. */
function checkObjectCollisions(room: Room, findings: ValidationFinding[]): void {
  const seen = new Map<string, string>(); // tileKey -> objectId
  for (const obj of room.objects) {
    const key = tileKey(obj.position);
    if (seen.has(key)) {
      findings.push({
        severity: "error",
        message: `object "${obj.id}" collides with object "${seen.get(key)}" at (${obj.position.col},${obj.position.row}) in room "${room.id}"`,
        roomId: room.id,
        objectId: obj.id,
      });
    } else {
      seen.set(key, obj.id);
    }
  }
}

/** Check 4b: no object (including exits) on the start position or any entry point. */
function checkObjectsOnSpecialTiles(
  room: Room,
  startRoomId: string,
  startPosition: Tile,
  findings: ValidationFinding[]
): void {
  const entryTileKeys = new Set(room.entryPoints.map((ep) => tileKey(ep.position)));

  for (const obj of room.objects) {
    const key = tileKey(obj.position);

    // Check start position (only relevant for the start room)
    if (room.id === startRoomId) {
      if (obj.position.col === startPosition.col && obj.position.row === startPosition.row) {
        findings.push({
          severity: "error",
          message: `object "${obj.id}" at (${obj.position.col},${obj.position.row}) occupies the start position in room "${room.id}"`,
          roomId: room.id,
          objectId: obj.id,
        });
      }
    }

    // Check entry points
    if (entryTileKeys.has(key)) {
      const ep = room.entryPoints.find((e) => tileKey(e.position) === key)!;
      findings.push({
        severity: "error",
        message: `object "${obj.id}" at (${obj.position.col},${obj.position.row}) occupies entry point "${ep.name}" in room "${room.id}"`,
        roomId: room.id,
        objectId: obj.id,
      });
    }
  }
}

/** Check: entry points not on exit tiles. */
function checkEntryPointsOnExits(room: Room, findings: ValidationFinding[]): void {
  // Collect exit tile keys (doors with targetRoom)
  const exitTileKeys = new Map<string, string>(); // tileKey -> objectId
  for (const obj of room.objects) {
    if (obj.type === "door" && (obj as DoorObject).targetRoom) {
      exitTileKeys.set(tileKey(obj.position), obj.id);
    }
  }

  for (const ep of room.entryPoints) {
    const key = tileKey(ep.position);
    if (exitTileKeys.has(key)) {
      findings.push({
        severity: "error",
        message: `entry point "${ep.name}" at (${ep.position.col},${ep.position.row}) is on an exit tile (object "${exitTileKeys.get(key)}") in room "${room.id}"`,
        roomId: room.id,
      });
    }
  }
}

/** Check: entry point names unique within a room. */
function checkEntryPointNameUniqueness(room: Room, findings: ValidationFinding[]): void {
  const seen = new Set<string>();
  for (const ep of room.entryPoints) {
    if (seen.has(ep.name)) {
      findings.push({
        severity: "error",
        message: `duplicate entry point name "${ep.name}" in room "${room.id}"`,
        roomId: room.id,
      });
    } else {
      seen.add(ep.name);
    }
  }
}

/** Check: every room reachable from the start room (locked exits treated as passable). */
function checkRoomReachability(level: Level, findings: ValidationFinding[]): void {
  // Build adjacency list: roomId -> Set of reachable room ids via exits
  const adjacency = new Map<string, Set<string>>();
  for (const room of level.rooms) {
    if (!adjacency.has(room.id)) {
      adjacency.set(room.id, new Set());
    }
    for (const obj of room.objects) {
      if (obj.type === "door") {
        const door = obj as DoorObject;
        if (door.targetRoom) {
          adjacency.get(room.id)!.add(door.targetRoom);
        }
      }
    }
  }

  // BFS from start room
  const visited = new Set<string>();
  const queue: string[] = [level.startRoom];
  visited.add(level.startRoom);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbours = adjacency.get(current) ?? new Set<string>();
    for (const neighbour of neighbours) {
      if (!visited.has(neighbour)) {
        visited.add(neighbour);
        queue.push(neighbour);
      }
    }
  }

  for (const room of level.rooms) {
    if (!visited.has(room.id)) {
      findings.push({
        severity: "error",
        message: `room "${room.id}" is unreachable from the start room "${level.startRoom}"`,
        roomId: room.id,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Warning checks
// ---------------------------------------------------------------------------

/** Warning: ghost/dialogue text ≥ 20 words. */
function checkGhostWordCount(room: Room, findings: ValidationFinding[]): void {
  for (const obj of room.objects) {
    if (obj.type === "ghost") {
      const ghost = obj as GhostObject;
      for (const variant of ghost.variants) {
        if (wordCount(variant.text) >= 20) {
          findings.push({
            severity: "warning",
            message: `ghost "${obj.id}" has a dialogue variant with ${wordCount(variant.text)} words (≥ 20) in room "${room.id}"`,
            roomId: room.id,
            objectId: obj.id,
          });
        }
      }
    }
  }
}

/** Warning: note/terminal text ≥ 40 words. */
function checkNoteTerminalWordCount(room: Room, findings: ValidationFinding[]): void {
  for (const obj of room.objects) {
    if (obj.type === "note" || obj.type === "terminal") {
      const textObj = obj as NoteObject | TerminalObject;
      for (const variant of textObj.variants) {
        if (wordCount(variant.text) >= 40) {
          findings.push({
            severity: "warning",
            message: `${obj.type} "${obj.id}" has a text variant with ${wordCount(variant.text)} words (≥ 40) in room "${room.id}"`,
            roomId: room.id,
            objectId: obj.id,
          });
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// engine-story checks: variants, flags, condition ids, win reachability
// ---------------------------------------------------------------------------

/** Every variant list in the level, with a label for messages. */
function variantLists(level: Level): { label: string; roomId?: string; objectId?: string; list: TextVariant[] }[] {
  const lists: { label: string; roomId?: string; objectId?: string; list: TextVariant[] }[] = [];
  for (const room of level.rooms) {
    if (room.entryText) lists.push({ label: `entry text of room "${room.id}"`, roomId: room.id, list: room.entryText });
    for (const obj of room.objects) {
      if (obj.type === "note" || obj.type === "terminal" || obj.type === "ghost") {
        lists.push({ label: `${obj.type} "${obj.id}"`, roomId: room.id, objectId: obj.id, list: obj.variants });
      }
    }
  }
  if (level.hudObjectives) lists.push({ label: "hudObjectives", list: level.hudObjectives });
  return lists;
}

function checkVariantsAndConditions(level: Level, findings: ValidationFinding[]): void {
  const itemIds = new Set<string>();
  const lockIds = new Set<string>();
  const objectIds = new Set<string>();
  for (const room of level.rooms) {
    for (const obj of room.objects) {
      objectIds.add(obj.id);
      if (obj.type === "item") itemIds.add(obj.id);
      if (obj.type === "door" && obj.lock) lockIds.add(obj.id);
    }
  }

  const setFlags = new Set<string>();
  for (const { list } of variantLists(level)) {
    for (const v of list) for (const f of v.setFlags ?? []) setFlags.add(f);
  }

  for (const { label, roomId, objectId, list } of variantLists(level)) {
    const last = list[list.length - 1];
    if (last && last.conditions && last.conditions.length > 0) {
      findings.push({ severity: "error", message: `${label} has no default variant (last variant has conditions)`, roomId, objectId });
    }
    for (const v of list) {
      for (const c of v.conditions ?? []) {
        if ("flag" in c) {
          if (!setFlags.has(c.flag)) {
            findings.push({ severity: "error", message: `flag "${c.flag}" read in ${label} is never set by any setFlags`, roomId, objectId });
          }
        } else if ("item" in c) {
          if (!itemIds.has(c.item)) {
            findings.push({ severity: "error", message: `condition in ${label} names nonexistent item "${c.item}"`, roomId, objectId });
          }
        } else if ("lock" in c) {
          if (!lockIds.has(c.lock)) {
            const what = objectIds.has(c.lock) ? "has no lock" : "does not exist";
            findings.push({ severity: "error", message: `condition in ${label} names lock "${c.lock}", which ${what}`, roomId, objectId });
          }
        }
      }
    }
  }
}

/**
 * Reachability search: grows the set of known items, answer sources, unlocked
 * doors and entered rooms until nothing changes. Order of optional rooms does
 * not matter. Reports unsatisfiable locks and an unreachable winExit.
 */
function checkProgression(level: Level, findings: ValidationFinding[]): void {
  const rooms = new Map(level.rooms.map((r) => [r.id, r]));
  const items = new Set<string>();
  const sources = new Set<string>();
  const unlocked = new Set<string>();
  const seeds = new Map<string, Map<string, Tile>>(); // roomId -> tileKey -> tile
  let winReached = false;
  let changed = true;

  const seed = (roomId: string, t: Tile): void => {
    const m = seeds.get(roomId) ?? new Map<string, Tile>();
    if (!m.has(tileKey(t))) {
      m.set(tileKey(t), t);
      seeds.set(roomId, m);
      changed = true;
    }
  };
  const add = (set: Set<string>, id: string): void => {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  };
  const satisfied = (door: DoorObject): boolean => {
    const lock = door.lock;
    if (!lock) return true;
    if (unlocked.has(door.id)) return true;
    if (lock.type === "item") return items.has(lock.requiredItemId);
    const ids = lock.answerSourceIds ?? [];
    return ids.length > 0 && ids.every((id) => sources.has(id));
  };

  if (rooms.has(level.startRoom)) seed(level.startRoom, level.startPosition);

  while (changed) {
    changed = false;
    for (const [roomId, roomSeeds] of seeds) {
      const room = rooms.get(roomId)!;
      const byTile = new Map<string, LevelObject>();
      for (const o of room.objects) byTile.set(tileKey(o.position), o);
      const walls = new Set(room.walls.map(tileKey));

      const reached = new Set<string>();
      const touched = new Set<LevelObject>();
      const stack: Tile[] = [];
      const visit = (t: Tile): void => {
        const k = tileKey(t);
        if (reached.has(k) || !inBounds(t, room.width, room.height) || walls.has(k)) return;
        const o = byTile.get(k);
        if (o) {
          touched.add(o);
          // Solid: any non-door object, or a door that is not yet open.
          if (o.type !== "door" || !satisfied(o)) return;
          if (o.targetRoom) return; // stepping on an exit leaves the room
        }
        reached.add(k);
        stack.push(t);
      };
      for (const t of roomSeeds.values()) visit(t);
      while (stack.length > 0) {
        const t = stack.pop()!;
        visit({ col: t.col + 1, row: t.row });
        visit({ col: t.col - 1, row: t.row });
        visit({ col: t.col, row: t.row + 1 });
        visit({ col: t.col, row: t.row - 1 });
      }

      for (const o of touched) {
        if (o.type === "door") {
          if (!satisfied(o)) continue;
          if (o.lock) add(unlocked, o.id);
          if (o.winExit) winReached = true;
          if (o.targetRoom && rooms.has(o.targetRoom)) {
            const ep = rooms.get(o.targetRoom)!.entryPoints.find((e) => e.name === o.targetEntryPoint);
            if (ep) seed(o.targetRoom, ep.position);
          }
        } else {
          add(sources, o.id);
          if (o.type === "item") add(items, o.id);
        }
      }
    }
  }

  let hasWinExit = false;
  for (const room of level.rooms) {
    for (const obj of room.objects) {
      if (obj.type !== "door") continue;
      if (obj.winExit) hasWinExit = true;
      const lock = obj.lock;
      if (!lock) continue;
      const base = { roomId: room.id, objectId: obj.id };
      if (lock.type === "item") {
        if (!items.has(lock.requiredItemId)) {
          findings.push({ severity: "error", message: `item lock on "${obj.id}" requires "${lock.requiredItemId}", which is not reachable before the lock`, ...base });
        }
      } else if (!lock.answerSourceIds || lock.answerSourceIds.length === 0) {
        findings.push({ severity: "error", message: `${lock.type} lock on "${obj.id}" declares no answerSourceIds`, ...base });
      } else {
        for (const id of lock.answerSourceIds) {
          if (!sources.has(id)) {
            findings.push({ severity: "error", message: `answer source "${id}" for ${lock.type} lock on "${obj.id}" is not reachable before the lock`, ...base });
          }
        }
      }
    }
  }
  if (hasWinExit && !winReached) {
    findings.push({ severity: "error", message: "no winExit door is reachable from the start" });
  }
}

// ---------------------------------------------------------------------------
// validateLevel — public entry point
// ---------------------------------------------------------------------------

/**
 * Runs all structural checks on a parsed Level.
 * Returns every finding; never throws.
 * Requirement 2.6: all checks run, all findings collected.
 */
export function validateLevel(level: Level): ValidationFinding[] {
  const findings: ValidationFinding[] = [];

  // --- Level-wide checks ---
  checkStartPosition(level, findings);
  checkRoomReachability(level, findings);
  checkVariantsAndConditions(level, findings);
  checkProgression(level, findings);

  // --- Per-room checks ---
  for (const room of level.rooms) {
    checkObjectBounds(room, findings);
    checkExitsAndEntryPointsOnWall(room, findings);
    checkObjectCollisions(room, findings);
    checkObjectsOnSpecialTiles(room, level.startRoom, level.startPosition, findings);
    checkEntryPointsOnExits(room, findings);
    checkEntryPointNameUniqueness(room, findings);
    checkGhostWordCount(room, findings);
    checkNoteTerminalWordCount(room, findings);
  }

  return findings;
}
