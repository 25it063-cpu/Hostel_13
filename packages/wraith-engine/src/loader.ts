// Wraith Engine — Level_Loader
// Parses a JSON string into a typed Level object, throwing LoadError for any
// schema or structural violation.

import {
  LoadError,
  Level,
  Room,
  LevelObject,
  Tile,
  EntryPoint,
  TextVariant,
  Lock,
} from "./types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Format the file prefix for error messages. */
function filePrefix(fileName?: string): string {
  return fileName ? `"${fileName}"` : `"<unknown>"`;
}

/** Throw if `value` is undefined/null/empty-string, using the standard message. */
function requireField(
  value: unknown,
  fieldPath: string,
  fileName?: string
): void {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  ) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

/** Throw if `value` is not a plain object (non-null, non-array). */
function assertObject(
  value: unknown,
  fieldPath: string,
  fileName?: string
): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

/** Throw if `value` is not a non-negative integer. */
function assertPositiveInt(
  value: unknown,
  fieldPath: string,
  fileName?: string
): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

/** Throw if `value` is not a non-negative integer (allowing 0). */
function assertNonNegInt(
  value: unknown,
  fieldPath: string,
  fileName?: string
): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

/** Throw if `value` is not a string with length > 0. */
function assertString(
  value: unknown,
  fieldPath: string,
  fileName?: string
): asserts value is string {
  if (typeof value !== "string" || value === "") {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

/** Throw if `value` is not an array. */
function assertArray(
  value: unknown,
  fieldPath: string,
  fileName?: string
): asserts value is unknown[] {
  if (!Array.isArray(value)) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}"`,
      { file: fileName }
    );
  }
}

// ---------------------------------------------------------------------------
// Tile parsing
// ---------------------------------------------------------------------------

function parseTile(
  raw: unknown,
  fieldPath: string,
  fileName?: string
): Tile {
  assertObject(raw, fieldPath, fileName);
  assertNonNegInt(raw.col, `${fieldPath}.col`, fileName);
  assertNonNegInt(raw.row, `${fieldPath}.row`, fileName);
  return { col: raw.col as number, row: raw.row as number };
}

// ---------------------------------------------------------------------------
// TextVariant parsing (optional — preserved without acting on them)
// ---------------------------------------------------------------------------

function parseTextVariant(raw: unknown, fieldPath: string, fileName?: string): TextVariant {
  assertObject(raw, fieldPath, fileName);
  // text must be a string or array of strings
  if (raw.text === undefined || raw.text === null) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "${fieldPath}.text"`,
      { file: fileName }
    );
  }
  const tv: TextVariant = { text: raw.text as string | string[] };
  if (raw.conditions !== undefined) {
    tv.conditions = raw.conditions as TextVariant["conditions"];
  }
  if (raw.setFlags !== undefined) {
    tv.setFlags = raw.setFlags as string[];
  }
  if (raw.winExit !== undefined) {
    tv.winExit = raw.winExit as boolean;
  }
  return tv;
}

function parseTextVariants(raw: unknown, fieldPath: string, fileName?: string): TextVariant[] {
  assertArray(raw, fieldPath, fileName);
  return (raw as unknown[]).map((v, i) => parseTextVariant(v, `${fieldPath}[${i}]`, fileName));
}

// ---------------------------------------------------------------------------
// Object parsing
// ---------------------------------------------------------------------------

const KNOWN_OBJECT_TYPES = new Set(["item", "door", "terminal", "note", "ghost"]);

function parseObject(
  raw: unknown,
  roomId: string,
  fileName?: string
): LevelObject {
  assertObject(raw, `object in room "${roomId}"`, fileName);

  // id
  if (typeof raw.id !== "string" || raw.id === "") {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "object.id" in room "${roomId}"`,
      { file: fileName, room: roomId }
    );
  }
  const id = raw.id as string;

  // type
  if (typeof raw.type !== "string") {
    throw new LoadError(
      `"${roomId}": object "${id}" has unknown type "${raw.type}"`,
      { file: fileName, room: roomId, objectId: id }
    );
  }
  if (!KNOWN_OBJECT_TYPES.has(raw.type)) {
    throw new LoadError(
      `"${roomId}": object "${id}" has unknown type "${raw.type}"`,
      { file: fileName, room: roomId, objectId: id }
    );
  }

  // position
  const position = parseTile(raw.position, `object "${id}".position`, fileName);

  const baseType = raw.type as LevelObject["type"];

  switch (baseType) {
    case "item": {
      assertString(raw.name, `object "${id}".name`, fileName);
      assertString(raw.description, `object "${id}".description`, fileName);
      return {
        id,
        type: "item",
        position,
        name: raw.name as string,
        description: raw.description as string,
      };
    }
    case "door": {
      const door: LevelObject & { type: "door" } = {
        id,
        type: "door",
        position,
      };
      // targetRoom & targetEntryPoint are optional for alcove doors;
      // if targetRoom is set, targetEntryPoint must also be set
      if (raw.targetRoom !== undefined) {
        if (typeof raw.targetRoom !== "string" || raw.targetRoom === "") {
          throw new LoadError(
            `${filePrefix(fileName)}: missing required field "door.targetRoom"`,
            { file: fileName, room: roomId, objectId: id }
          );
        }
        door.targetRoom = raw.targetRoom as string;
      }
      if (raw.targetEntryPoint !== undefined) {
        if (typeof raw.targetEntryPoint !== "string" || raw.targetEntryPoint === "") {
          throw new LoadError(
            `${filePrefix(fileName)}: missing required field "door.targetEntryPoint"`,
            { file: fileName, room: roomId, objectId: id }
          );
        }
        door.targetEntryPoint = raw.targetEntryPoint as string;
      }
      // Preserve optional lock (engine-puzzles) without acting on it
      if (raw.lock !== undefined) {
        door.lock = raw.lock as Lock;
      }
      if (raw.winExit !== undefined) {
        door.winExit = raw.winExit as boolean;
      }
      return door;
    }
    case "terminal": {
      // variants is required and must be non-empty
      if (
        raw.variants === undefined ||
        raw.variants === null ||
        (Array.isArray(raw.variants) && raw.variants.length === 0)
      ) {
        throw new LoadError(
          `${filePrefix(fileName)}: missing required field "object \"${id}\".variants"`,
          { file: fileName, room: roomId, objectId: id }
        );
      }
      assertArray(raw.variants, `object "${id}".variants`, fileName);
      return {
        id,
        type: "terminal",
        position,
        variants: parseTextVariants(raw.variants, `object "${id}".variants`, fileName),
      };
    }
    case "note": {
      // variants is required and must be non-empty
      if (
        raw.variants === undefined ||
        raw.variants === null ||
        (Array.isArray(raw.variants) && raw.variants.length === 0)
      ) {
        throw new LoadError(
          `${filePrefix(fileName)}: missing required field "object \"${id}\".variants"`,
          { file: fileName, room: roomId, objectId: id }
        );
      }
      assertArray(raw.variants, `object "${id}".variants`, fileName);
      return {
        id,
        type: "note",
        position,
        variants: parseTextVariants(raw.variants, `object "${id}".variants`, fileName),
      };
    }
    case "ghost": {
      assertString(raw.characterId, `object "${id}".characterId`, fileName);
      assertArray(raw.variants, `object "${id}".variants`, fileName);
      return {
        id,
        type: "ghost",
        position,
        characterId: raw.characterId as string,
        variants: parseTextVariants(raw.variants, `object "${id}".variants`, fileName),
      };
    }
    default: {
      // Should be unreachable due to KNOWN_OBJECT_TYPES check, but TypeScript
      const _exhaustive: never = baseType;
      void _exhaustive;
      throw new LoadError(
        `"${roomId}": object "${id}" has unknown type "${baseType}"`,
        { file: fileName, room: roomId, objectId: id }
      );
    }
  }
}

// ---------------------------------------------------------------------------
// EntryPoint parsing
// ---------------------------------------------------------------------------

function parseEntryPoint(raw: unknown, idx: number, roomId: string, fileName?: string): EntryPoint {
  assertObject(raw, `entryPoints[${idx}]`, fileName);
  assertString(raw.name, `entryPoints[${idx}].name`, fileName);
  const position = parseTile(raw.position, `entryPoints[${idx}].position`, fileName);
  return {
    name: raw.name as string,
    position,
  };
}

// ---------------------------------------------------------------------------
// Room parsing
// ---------------------------------------------------------------------------

function parseRoom(raw: unknown, fileName?: string): Room {
  assertObject(raw, "room", fileName);
  assertString(raw.id, "room.id", fileName);
  const roomId = raw.id as string;

  assertPositiveInt(raw.width, `room "${roomId}".width`, fileName);
  assertPositiveInt(raw.height, `room "${roomId}".height`, fileName);

  assertArray(raw.walls, `room "${roomId}".walls`, fileName);
  const walls = (raw.walls as unknown[]).map((w, i) =>
    parseTile(w, `room "${roomId}".walls[${i}]`, fileName)
  );

  assertArray(raw.objects, `room "${roomId}".objects`, fileName);
  const objects: LevelObject[] = (raw.objects as unknown[]).map((o) =>
    parseObject(o, roomId, fileName)
  );

  assertArray(raw.entryPoints, `room "${roomId}".entryPoints`, fileName);
  const entryPoints: EntryPoint[] = (raw.entryPoints as unknown[]).map((ep, i) =>
    parseEntryPoint(ep, i, roomId, fileName)
  );

  const room: Room = {
    id: roomId,
    width: raw.width as number,
    height: raw.height as number,
    walls,
    objects,
    entryPoints,
  };

  // Optional engine-story field
  if (raw.entryText !== undefined) {
    room.entryText = parseTextVariants(raw.entryText, `room "${roomId}".entryText`, fileName);
  }

  return room;
}

// ---------------------------------------------------------------------------
// Cross-room structural checks
// ---------------------------------------------------------------------------

/** Collect all object IDs across the whole level, throwing on duplicates. */
function checkDuplicateIds(rooms: Room[], fileName?: string): void {
  const seen = new Map<string, string>(); // id -> roomId
  for (const room of rooms) {
    for (const obj of room.objects) {
      if (seen.has(obj.id)) {
        throw new LoadError(
          `level: duplicate object id "${obj.id}" in room "${room.id}"`,
          { file: fileName, room: room.id, objectId: obj.id }
        );
      }
      seen.set(obj.id, room.id);
    }
  }
}

/** Verify all exits resolve to real rooms and entry points. */
function checkExitTargets(rooms: Room[], fileName?: string): void {
  // Build lookup maps
  const roomById = new Map<string, Room>(rooms.map((r) => [r.id, r]));

  for (const room of rooms) {
    for (const obj of room.objects) {
      if (obj.type !== "door") continue;
      if (!obj.targetRoom) continue; // alcove door, no cross-room target

      const targetRoom = roomById.get(obj.targetRoom);
      if (!targetRoom) {
        throw new LoadError(
          `"${room.id}": exit "${obj.id}" targets unknown room "${obj.targetRoom}"`,
          { file: fileName, room: room.id, objectId: obj.id }
        );
      }

      // If targetRoom is set, targetEntryPoint must be set
      if (!obj.targetEntryPoint) {
        throw new LoadError(
          `${filePrefix(fileName)}: missing required field "door.targetEntryPoint"`,
          { file: fileName, room: room.id, objectId: obj.id }
        );
      }

      const ep = targetRoom.entryPoints.find((e) => e.name === obj.targetEntryPoint);
      if (!ep) {
        throw new LoadError(
          `"${room.id}": exit "${obj.id}" targets unknown entry point "${obj.targetEntryPoint}" in room "${obj.targetRoom}"`,
          { file: fileName, room: room.id, objectId: obj.id }
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// loadLevel — public entry point
// ---------------------------------------------------------------------------

export function loadLevel(json: string, fileName?: string): Level {
  // 1. Parse JSON
  if (!json || json.trim() === "") {
    throw new LoadError(`${filePrefix(fileName)}: not valid JSON`, {
      file: fileName,
    });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new LoadError(`${filePrefix(fileName)}: not valid JSON`, {
      file: fileName,
    });
  }

  // 2. Must be a plain object
  assertObject(raw, "level", fileName);

  // 3. startRoom
  if (
    typeof raw.startRoom !== "string" ||
    raw.startRoom === "" ||
    raw.startRoom === undefined
  ) {
    // Check whether it's the "not exactly one" case or a missing field
    if (raw.startRoom === undefined || raw.startRoom === null) {
      throw new LoadError(
        `level: must define exactly one startRoom and one startPosition`,
        { file: fileName }
      );
    }
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "startRoom"`,
      { file: fileName }
    );
  }

  // 4. startPosition
  if (raw.startPosition === undefined || raw.startPosition === null) {
    throw new LoadError(
      `level: must define exactly one startRoom and one startPosition`,
      { file: fileName }
    );
  }
  const startPosition = parseTile(raw.startPosition, "startPosition", fileName);

  // 5. rooms
  if (raw.rooms === undefined || raw.rooms === null) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "rooms"`,
      { file: fileName }
    );
  }
  assertArray(raw.rooms, "rooms", fileName);
  if ((raw.rooms as unknown[]).length === 0) {
    throw new LoadError(
      `${filePrefix(fileName)}: missing required field "rooms"`,
      { file: fileName }
    );
  }

  const rooms: Room[] = (raw.rooms as unknown[]).map((r) => parseRoom(r, fileName));

  // 6. Verify startRoom references an existing room
  const startRoomExists = rooms.some((r) => r.id === raw.startRoom);
  if (!startRoomExists) {
    throw new LoadError(
      `level: must define exactly one startRoom and one startPosition`,
      { file: fileName }
    );
  }

  // 7. Duplicate object IDs (across the whole level)
  checkDuplicateIds(rooms, fileName);

  // 8. Exit targets
  checkExitTargets(rooms, fileName);

  // 9. Build the Level object, preserving optional later-stage fields
  const level: Level = {
    startRoom: raw.startRoom as string,
    startPosition,
    rooms,
  };

  if (raw.introLines !== undefined) {
    level.introLines = raw.introLines as string[];
  }
  if (raw.winTextLines !== undefined) {
    level.winTextLines = raw.winTextLines as string[];
  }
  if (raw.hudObjectives !== undefined) {
    level.hudObjectives = parseTextVariants(
      raw.hudObjectives,
      "hudObjectives",
      fileName
    );
  }

  return level;
}
