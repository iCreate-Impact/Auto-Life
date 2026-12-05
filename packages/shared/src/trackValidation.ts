/**
 * Runtime validation for TrackDefinition. Structural checks plus a
 * deterministic centreline sample so gates and zones cannot point past the
 * track or contradict the spline contract.
 */

import type { Vec3 } from "./carDefinition";
import {
  TRACK_INTERPOLATION,
  TRACK_SCHEMA_VERSION,
  type TrackBounds,
  type TrackControlPoint,
  type TrackDefinition,
  type TrackGate,
  type TrackKerb,
  type TrackKind,
  type TrackPitBox,
  type TrackPitLane,
  type TrackRacingLinePoint,
  type TrackSector,
  type TrackSide,
  type TrackSplineDefinition,
  type TrackSurfaceKind,
  type TrackSurfaceZone,
  type TrackWall,
} from "./trackDefinition";
import { sampleTrackSpline } from "./trackGeometry";

const TRACK_ID_PATTERN = /^[a-z0-9-]+$/;
const GATE_KINDS = [
  "start",
  "finish",
  "startFinish",
  "sector",
  "split",
] as const;
const SURFACES = [
  "asphalt",
  "wetAsphalt",
  "kerb",
  "grass",
  "dirt",
  "gravel",
  "concrete",
] as const;
const SIDES = ["left", "right"] as const;
const SURFACE_GAP_TOLERANCE_M = 0.01;

export function validateTrackDefinition(input: unknown): TrackDefinition {
  const root = asObject(input, "track");
  const schemaVersion = readInteger(
    root,
    "schemaVersion",
    "track.schemaVersion",
  );
  if (schemaVersion !== TRACK_SCHEMA_VERSION) {
    throw new Error(
      `track.schemaVersion: expected ${TRACK_SCHEMA_VERSION}, got ${schemaVersion}.`,
    );
  }
  const id = readString(root, "id", "track.id");
  if (!TRACK_ID_PATTERN.test(id)) {
    throw new Error("track.id: use lowercase letters, digits and hyphens.");
  }
  const revision = readInteger(root, "revision", "track.revision", 1);
  const name = readString(root, "name", "track.name");
  const kind = readEnum(root, "kind", ["circuit", "hillclimb"] as const, "track.kind");
  const closed = readBoolean(root, "closed", "track.closed");
  if (kind === "circuit" && !closed) {
    throw new Error("track.closed: a circuit must be closed.");
  }
  if (kind === "hillclimb" && closed) {
    throw new Error("track.closed: a hillclimb must be open.");
  }

  const spline = validateSpline(
    asObject(root.spline, "track.spline"),
    closed,
  );
  const sampling = sampleTrackSpline(spline, closed);
  if (!(sampling.lengthM > 0)) {
    throw new Error("track.spline: centreline length must be positive.");
  }
  const lengthM = sampling.lengthM;

  const gates = validateGates(
    asArray(root.gates, "track.gates"),
    kind,
    closed,
    lengthM,
  );
  const sectors = validateSectors(
    asArray(root.sectors, "track.sectors"),
    gates,
    closed,
  );
  const surfaces = validateSurfaces(
    asArray(root.surfaces, "track.surfaces"),
    lengthM,
  );
  const kerbs = validateKerbs(
    asArray(root.kerbs, "track.kerbs"),
    lengthM,
  );
  const walls = validateWalls(
    asArray(root.walls, "track.walls"),
    lengthM,
  );
  const boundsM = validateBounds(
    asObject(root.boundsM, "track.boundsM"),
    spline.points,
    sampling.samples,
  );
  const pitLane =
    root.pitLane === undefined
      ? undefined
      : kind === "circuit"
        ? validatePitLane(
            asObject(root.pitLane, "track.pitLane"),
            lengthM,
          )
        : (() => {
            throw new Error("track.pitLane: only circuits may define a pit lane.");
          })();
  const racingLine =
    root.racingLine === undefined
      ? undefined
      : validateRacingLine(
          asArray(root.racingLine, "track.racingLine"),
          lengthM,
        );

  return {
    schemaVersion: TRACK_SCHEMA_VERSION,
    id,
    revision,
    name,
    kind,
    closed,
    spline,
    gates,
    sectors,
    surfaces,
    kerbs,
    walls,
    boundsM,
    ...(pitLane ? { pitLane } : {}),
    ...(racingLine ? { racingLine } : {}),
  };
}

function validateSpline(
  input: Record<string, unknown>,
  closed: boolean,
): TrackSplineDefinition {
  const interpolation = readString(
    input,
    "interpolation",
    "track.spline.interpolation",
  );
  if (interpolation !== TRACK_INTERPOLATION) {
    throw new Error(
      `track.spline.interpolation: expected ${TRACK_INTERPOLATION}, got ${interpolation}.`,
    );
  }
  const sampleSpacingM = readNumber(
    input,
    "sampleSpacingM",
    "track.spline.sampleSpacingM",
    0.5,
    20,
  );
  const rawPoints = asArray(input.points, "track.spline.points");
  if (rawPoints.length < (closed ? 3 : 2)) {
    throw new Error(
      `track.spline.points: expected at least ${closed ? 3 : 2} points.`,
    );
  }
  if (rawPoints.length > 10_000) {
    throw new Error("track.spline.points: too many control points.");
  }

  const points = rawPoints.map((raw, index) => {
    const path = `track.spline.points[${index}]`;
    const point = asObject(raw, path);
    return {
      positionM: readVec3(point, "positionM", `${path}.positionM`),
      widthM: readNumber(point, "widthM", `${path}.widthM`, 2, 40),
      bankingRad: readNumber(
        point,
        "bankingRad",
        `${path}.bankingRad`,
        -0.5,
        0.5,
      ),
    } satisfies TrackControlPoint;
  });

  for (let index = 0; index < points.length; index += 1) {
    const nextIndex = (index + 1) % points.length;
    if (!closed && index === points.length - 1) {
      break;
    }
    if (distance(points[index].positionM, points[nextIndex].positionM) <= 1e-3) {
      throw new Error(
        `track.spline.points[${nextIndex}]: adjacent control points must be distinct.`,
      );
    }
  }

  return {
    interpolation: TRACK_INTERPOLATION,
    sampleSpacingM,
    points,
  };
}

function validateGates(
  raw: readonly unknown[],
  kind: TrackKind,
  closed: boolean,
  lengthM: number,
): TrackGate[] {
  if (raw.length === 0) {
    throw new Error("track.gates: need at least one gate.");
  }
  const gates = raw.map((value, index) => {
    const path = `track.gates[${index}]`;
    const gate = asObject(value, path);
    const id = readString(gate, "id", `${path}.id`);
    if (!TRACK_ID_PATTERN.test(id)) {
      throw new Error(`${path}.id: use lowercase letters, digits and hyphens.`);
    }
    return {
      id,
      kind: readEnum(gate, "kind", GATE_KINDS, `${path}.kind`),
      sM: readNumber(gate, "sM", `${path}.sM`, 0, lengthM),
      widthM: readNumber(gate, "widthM", `${path}.widthM`, 2, 40),
      heightM: readNumber(gate, "heightM", `${path}.heightM`, 1, 20),
    } satisfies TrackGate;
  });

  const ids = new Set<string>();
  for (const gate of gates) {
    if (ids.has(gate.id)) {
      throw new Error(`track.gates: duplicate id ${gate.id}.`);
    }
    ids.add(gate.id);
  }

  if (kind === "circuit") {
    const startFinish = gates.filter((gate) => gate.kind === "startFinish");
    if (startFinish.length !== 1) {
      throw new Error("track.gates: a circuit needs exactly one startFinish gate.");
    }
    if (startFinish[0].sM > 0.5) {
      throw new Error("track.gates: the startFinish gate must be at sM 0.");
    }
    if (gates.some((gate) => gate.kind === "start" || gate.kind === "finish")) {
      throw new Error(
        "track.gates: a circuit uses startFinish instead of start/finish.",
      );
    }
  } else {
    const starts = gates.filter((gate) => gate.kind === "start");
    const finishes = gates.filter((gate) => gate.kind === "finish");
    if (starts.length !== 1 || finishes.length !== 1) {
      throw new Error("track.gates: a hillclimb needs one start and one finish.");
    }
    if (starts[0].sM > 0.5) {
      throw new Error("track.gates: the start gate must be at sM 0.");
    }
    if (Math.abs(finishes[0].sM - lengthM) > 1) {
      throw new Error("track.gates: the finish gate must be at the track end.");
    }
    if (gates.some((gate) => gate.kind === "startFinish")) {
      throw new Error(
        "track.gates: a hillclimb uses start/finish instead of startFinish.",
      );
    }
  }

  if (closed) {
    const nonStart = gates.filter((gate) => gate.kind !== "startFinish");
    if (
      nonStart.some(
        (gate) =>
          gate.sM > 0.5 &&
          gate.sM < 1 &&
          gate.kind !== "sector" &&
          gate.kind !== "split",
      )
    ) {
      throw new Error("track.gates: gate is too close to the startFinish seam.");
    }
  }

  return gates;
}

function validateSectors(
  raw: readonly unknown[],
  gates: readonly TrackGate[],
  closed: boolean,
): TrackSector[] {
  if (raw.length === 0) {
    throw new Error("track.sectors: need at least one sector.");
  }
  const gateById = new Map(gates.map((gate) => [gate.id, gate]));
  const sectors = raw.map((value, index) => {
    const path = `track.sectors[${index}]`;
    const sector = asObject(value, path);
    const sectorIndex = readInteger(
      sector,
      "index",
      `${path}.index`,
      1,
      99,
    );
    if (sectorIndex !== index + 1) {
      throw new Error(`${path}.index: expected ${index + 1}.`);
    }
    const startGateId = readString(
      sector,
      "startGateId",
      `${path}.startGateId`,
    );
    const endGateId = readString(
      sector,
      "endGateId",
      `${path}.endGateId`,
    );
    const startGate = gateById.get(startGateId);
    const endGate = gateById.get(endGateId);
    if (!startGate || !endGate) {
      throw new Error(`${path}: sector gate id is not defined in track.gates.`);
    }
    if (startGateId === endGateId) {
      throw new Error(`${path}: start and end gates must differ.`);
    }
    if (startGate.sM < endGate.sM) {
      return { index: sectorIndex, startGateId, endGateId } satisfies TrackSector;
    }
    if (!closed) {
      throw new Error(`${path}: sectors must run forward on an open track.`);
    }
    return { index: sectorIndex, startGateId, endGateId } satisfies TrackSector;
  });

  const lastIndex = sectors.length - 1;
  for (let index = 0; index < lastIndex; index += 1) {
    if (sectors[index].endGateId !== sectors[index + 1].startGateId) {
      throw new Error(
        `track.sectors[${index + 1}]: startGateId must match the previous sector's endGateId.`,
      );
    }
  }
  if (closed) {
    if (sectors[lastIndex].endGateId !== sectors[0].startGateId) {
      throw new Error(
        "track.sectors: the last sector must end at the first sector's start gate.",
      );
    }
    if (gateById.get(sectors[0].startGateId)?.kind !== "startFinish") {
      throw new Error("track.sectors: a circuit must start at startFinish.");
    }
  } else {
    if (gateById.get(sectors[0].startGateId)?.kind !== "start") {
      throw new Error("track.sectors: a hillclimb must start at the start gate.");
    }
    if (gateById.get(sectors[lastIndex].endGateId)?.kind !== "finish") {
      throw new Error("track.sectors: a hillclimb must end at the finish gate.");
    }
  }

  return sectors;
}

function validateSurfaces(
  raw: readonly unknown[],
  lengthM: number,
): TrackSurfaceZone[] {
  const zones = raw.map((value, index) => {
    const path = `track.surfaces[${index}]`;
    const zone = asObject(value, path);
    const id = readString(zone, "id", `${path}.id`);
    if (!TRACK_ID_PATTERN.test(id)) {
      throw new Error(`${path}.id: use lowercase letters, digits and hyphens.`);
    }
    const sStartM = readNumber(zone, "sStartM", `${path}.sStartM`, 0, lengthM);
    const sEndM = readNumber(zone, "sEndM", `${path}.sEndM`, 0, lengthM);
    if (sEndM <= sStartM) {
      throw new Error(`${path}: sEndM must be greater than sStartM.`);
    }
    return {
      id,
      surface: readEnum(
        zone,
        "surface",
        SURFACES,
        `${path}.surface`,
      ) as TrackSurfaceKind,
      sStartM,
      sEndM,
    } satisfies TrackSurfaceZone;
  });

  const ids = new Set<string>();
  for (const zone of zones) {
    if (ids.has(zone.id)) {
      throw new Error(`track.surfaces: duplicate id ${zone.id}.`);
    }
    ids.add(zone.id);
  }
  if (!zones.some((zone) => zone.surface === "asphalt")) {
    throw new Error("track.surfaces: need at least one asphalt zone.");
  }

  const sorted = [...zones].sort((a, b) => a.sStartM - b.sStartM);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) {
    throw new Error("track.surfaces: need at least one zone.");
  }
  if (first.sStartM > SURFACE_GAP_TOLERANCE_M) {
    throw new Error("track.surfaces: the first zone must start at 0 m.");
  }
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (current.sStartM < previous.sEndM - SURFACE_GAP_TOLERANCE_M) {
      throw new Error(
        `track.surfaces: zones ${previous.id} and ${current.id} overlap.`,
      );
    }
    if (current.sStartM > previous.sEndM + SURFACE_GAP_TOLERANCE_M) {
      throw new Error(
        `track.surfaces: gap between zones ${previous.id} and ${current.id}.`,
      );
    }
  }
  if (last.sEndM < lengthM - SURFACE_GAP_TOLERANCE_M) {
    throw new Error("track.surfaces: the last zone must end at the track length.");
  }
  return zones;
}

function validateKerbs(
  raw: readonly unknown[],
  lengthM: number,
): TrackKerb[] {
  return raw.map((value, index) => {
    const path = `track.kerbs[${index}]`;
    const kerb = asObject(value, path);
    const sStartM = readNumber(kerb, "sStartM", `${path}.sStartM`, 0, lengthM);
    const sEndM = readNumber(kerb, "sEndM", `${path}.sEndM`, 0, lengthM);
    if (sEndM <= sStartM) {
      throw new Error(`${path}: sEndM must be greater than sStartM.`);
    }
    return {
      side: readEnum(kerb, "side", SIDES, `${path}.side`) as TrackSide,
      sStartM,
      sEndM,
      widthM: readNumber(kerb, "widthM", `${path}.widthM`, 0.1, 5),
      heightM: readNumber(kerb, "heightM", `${path}.heightM`, 0.005, 0.5),
    } satisfies TrackKerb;
  });
}

function validateWalls(
  raw: readonly unknown[],
  lengthM: number,
): TrackWall[] {
  return raw.map((value, index) => {
    const path = `track.walls[${index}]`;
    const wall = asObject(value, path);
    const sStartM = readNumber(wall, "sStartM", `${path}.sStartM`, 0, lengthM);
    const sEndM = readNumber(wall, "sEndM", `${path}.sEndM`, 0, lengthM);
    if (sEndM <= sStartM) {
      throw new Error(`${path}: sEndM must be greater than sStartM.`);
    }
    return {
      side: readEnum(wall, "side", SIDES, `${path}.side`) as TrackSide,
      sStartM,
      sEndM,
      offsetM: readNumber(wall, "offsetM", `${path}.offsetM`, -50, 50),
      heightM: readNumber(wall, "heightM", `${path}.heightM`, 0.2, 10),
    } satisfies TrackWall;
  });
}

function validateBounds(
  input: Record<string, unknown>,
  points: readonly TrackControlPoint[],
  samples: readonly { positionM: Vec3 }[],
): TrackBounds {
  const min = readVec3(input, "min", "track.boundsM.min");
  const max = readVec3(input, "max", "track.boundsM.max");
  if (min.some((value, index) => value >= max[index])) {
    throw new Error("track.boundsM: min must be smaller than max on every axis.");
  }
  for (const point of points) {
    if (!insideBounds(point.positionM, min, max, 1)) {
      throw new Error("track.boundsM: a control point lies outside the bounds.");
    }
  }
  for (const sample of samples) {
    if (!insideBounds(sample.positionM, min, max, 1)) {
      throw new Error("track.boundsM: a sampled point lies outside the bounds.");
    }
  }
  return { min, max };
}

function validatePitLane(
  input: Record<string, unknown>,
  lengthM: number,
): TrackPitLane {
  const entrySM = readNumber(input, "entrySM", "track.pitLane.entrySM", 0, lengthM);
  const exitSM = readNumber(input, "exitSM", "track.pitLane.exitSM", 0, lengthM);
  if (entrySM === exitSM) {
    throw new Error("track.pitLane: entrySM and exitSM must differ.");
  }
  const boxes = validatePitBoxes(
    asArray(input.boxes, "track.pitLane.boxes"),
    lengthM,
  );
  if (boxes.length === 0) {
    throw new Error("track.pitLane.boxes: need at least one pit box.");
  }
  const side = readEnum(
    input,
    "side",
    SIDES,
    "track.pitLane.side",
  ) as TrackSide;
  const offsetM = readNumber(
    input,
    "offsetM",
    "track.pitLane.offsetM",
    2,
    50,
  );
  const widthM = readNumber(input, "widthM", "track.pitLane.widthM", 2, 20);
  const laneCenterM = side === "left" ? offsetM : -offsetM;
  for (const box of boxes) {
    if (Math.abs(box.offsetM - laneCenterM) > widthM * 0.5) {
      throw new Error(
        `track.pitLane.boxes: box ${box.id} lies outside the pit lane width.`,
      );
    }
  }
  return {
    entrySM,
    exitSM,
    speedLimitKph: readNumber(
      input,
      "speedLimitKph",
      "track.pitLane.speedLimitKph",
      20,
      120,
    ),
    widthM,
    side,
    offsetM,
    boxes,
  };
}

function validatePitBoxes(
  raw: readonly unknown[],
  lengthM: number,
): TrackPitBox[] {
  const ids = new Set<string>();
  return raw.map((value, index) => {
    const path = `track.pitLane.boxes[${index}]`;
    const box = asObject(value, path);
    const id = readString(box, "id", `${path}.id`);
    if (!TRACK_ID_PATTERN.test(id)) {
      throw new Error(`${path}.id: use lowercase letters, digits and hyphens.`);
    }
    if (ids.has(id)) {
      throw new Error(`track.pitLane.boxes: duplicate id ${id}.`);
    }
    ids.add(id);
    return {
      id,
      sM: readNumber(box, "sM", `${path}.sM`, 0, lengthM),
      offsetM: readNumber(box, "offsetM", `${path}.offsetM`, -50, 50),
    } satisfies TrackPitBox;
  });
}

function validateRacingLine(
  raw: readonly unknown[],
  lengthM: number,
): TrackRacingLinePoint[] {
  if (raw.length < 2) {
    throw new Error("track.racingLine: need at least two points.");
  }
  let previousS = -1;
  return raw.map((value, index) => {
    const path = `track.racingLine[${index}]`;
    const point = asObject(value, path);
    const sM = readNumber(point, "sM", `${path}.sM`, 0, lengthM);
    if (sM <= previousS) {
      throw new Error(`${path}.sM: must increase monotonically.`);
    }
    previousS = sM;
    return {
      sM,
      offsetM: readNumber(point, "offsetM", `${path}.offsetM`, -50, 50),
    } satisfies TrackRacingLinePoint;
  });
}

function insideBounds(
  point: Vec3,
  min: Vec3,
  max: Vec3,
  toleranceM: number,
): boolean {
  return point.every(
    (value, index) =>
      value >= min[index] - toleranceM && value <= max[index] + toleranceM,
  );
}

function distance(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function asObject(
  input: unknown,
  path: string,
): Record<string, unknown> {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new Error(`${path}: expected an object.`);
  }
  return input as Record<string, unknown>;
}

function asArray(input: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(input)) {
    throw new Error(`${path}: expected an array.`);
  }
  return input;
}

function readString(
  input: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${path}: expected a non-empty string.`);
  }
  return value;
}

function readBoolean(
  input: Record<string, unknown>,
  key: string,
  path: string,
): boolean {
  const value = input[key];
  if (typeof value !== "boolean") {
    throw new Error(`${path}: expected a boolean.`);
  }
  return value;
}

function readNumber(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  return readFiniteNumber(input[key], path, min, max);
}

function readInteger(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  const value = readNumber(input, key, path, min, max);
  if (!Number.isInteger(value)) {
    throw new Error(`${path}: expected an integer.`);
  }
  return value;
}

function readFiniteNumber(
  value: unknown,
  path: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${path}: expected a finite number from ${min} to ${max}.`);
  }
  return value;
}

function readVec3(
  input: Record<string, unknown>,
  key: string,
  path: string,
): Vec3 {
  const value = asArray(input[key], path);
  if (value.length !== 3) {
    throw new Error(`${path}: expected three numbers.`);
  }
  return [
    readFiniteNumber(value[0], `${path}[0]`, -Infinity, Infinity),
    readFiniteNumber(value[1], `${path}[1]`, -Infinity, Infinity),
    readFiniteNumber(value[2], `${path}[2]`, -Infinity, Infinity),
  ];
}

function readEnum<const T extends readonly string[]>(
  input: Record<string, unknown>,
  key: string,
  allowed: T,
  path: string,
): T[number] {
  const value = input[key];
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new Error(`${path}: expected one of ${allowed.join(", ")}.`);
  }
  return value as T[number];
}
