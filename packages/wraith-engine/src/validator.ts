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
