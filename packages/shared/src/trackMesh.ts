/**
 * Pure track mesh generation shared by the renderer and physics colliders.
 *
 * The centreline always comes from `sampleTrackSpline`; this module only
 * extrudes road, kerb and wall strips around the sampled frame. It has no DOM
 * or Three.js imports so the same triangles can be used headlessly.
 */

import type { Vec3 } from "./carDefinition";
import type {
  TrackDefinition,
  TrackKerb,
  TrackPitLane,
  TrackSide,
  TrackSurfaceKind,
  TrackWall,
} from "./trackDefinition";
import { sampleTrackSpline, type TrackSample } from "./trackGeometry";

export interface TrackMeshData {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly uvs: Float32Array;
}

export interface TrackMeshSection {
  readonly surface: TrackSurfaceKind;
  readonly mesh: TrackMeshData;
}

export interface TrackRunoffSection extends TrackMeshSection {
  readonly side: TrackSide;
  readonly sStartM: number;
  readonly sEndM: number;
}

export interface TrackMeshSet {
  readonly lengthM: number;
  readonly road: readonly TrackMeshSection[];
  readonly kerbs: readonly TrackMeshSection[];
  readonly walls: readonly TrackMeshSection[];
  /**
   * Gravel shoulder plus grass runoff on both sides of every road surface
   * zone. The strip follows the same sampled frame and elevation as the road,
   * so running wide on the hillside does not fall through to the flat slab.
   */
  readonly runoff: readonly TrackRunoffSection[];
  /** Drivable pit-lane ribbon, split at the start/finish wrap when needed. */
  readonly pitLane: readonly TrackMeshSection[];
  /** Painted pit-box rectangles laid on top of the pit-lane ribbon. */
  readonly pitBoxes: readonly TrackMeshSection[];
  readonly samples: readonly TrackSample[];
}

const ROAD_TEXTURE_METERS = 8;
const KERB_TEXTURE_METERS = 2;
const RUNOFF_TEXTURE_METERS = 4;
const RUNOFF_SHOULDER_WIDTH_M = 2;
const RUNOFF_GRASS_WIDTH_M = 8;
const RUNOFF_EDGE_DROP_M = 0.02;
const PIT_SURFACE_LIFT_M = 0.015;
const PIT_BOX_SURFACE_LIFT_M = 0.025;
const PIT_BOX_HALF_LENGTH_M = 4;
const PIT_BOX_HALF_WIDTH_M = 2.25;
const UP: Vec3 = [0, 1, 0];

interface MutableMesh {
  positions: number[];
  indices: number[];
  uvs: number[];
}

function createMutableMesh(): MutableMesh {
  return { positions: [], indices: [], uvs: [] };
}

function toMeshData(mesh: MutableMesh): TrackMeshData {
  return {
    positions: new Float32Array(mesh.positions),
    indices: new Uint32Array(mesh.indices),
    uvs: new Float32Array(mesh.uvs),
  };
}

interface Frame {
  readonly left: Vec3;
  readonly up: Vec3;
}

function frameAt(sample: TrackSample): Frame {
  const tangent = sample.tangentM;
  let left = cross(UP, tangent);
  if (length(left) < 1e-6) {
    left = [1, 0, 0];
  } else {
    left = normalize(left);
  }
  const normal = normalize(cross(tangent, left));
  const banking = sample.bankingRad;
  const bankedLeft = normalize([
    left[0] * Math.cos(banking) + normal[0] * Math.sin(banking),
    left[1] * Math.cos(banking) + normal[1] * Math.sin(banking),
    left[2] * Math.cos(banking) + normal[2] * Math.sin(banking),
  ]);
  const bankedUp = normalize(cross(tangent, bankedLeft));
  return { left: bankedLeft, up: bankedUp };
}

function addRoad(mesh: MutableMesh, samples: readonly TrackSample[]): void {
  for (const sample of samples) {
    const frame = frameAt(sample);
    const halfWidth = sample.widthM * 0.5;
    const left = add(sample.positionM, scale(frame.left, halfWidth));
    const right = add(sample.positionM, scale(frame.left, -halfWidth));
    mesh.positions.push(...left, ...right);
    const v = sample.sM / ROAD_TEXTURE_METERS;
    mesh.uvs.push(0, v, 1, v);
  }

  for (let row = 0; row < samples.length - 1; row += 1) {
    const left = row * 2;
    const right = left + 1;
    const nextLeft = left + 2;
    const nextRight = left + 3;
    mesh.indices.push(left, nextLeft, right);
    mesh.indices.push(right, nextLeft, nextRight);
  }
}

function addRunoff(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  side: TrackSide,
  innerOffsetM: number,
  outerOffsetM: number,
): void {
  const sign = trackSideSign(side);
  for (const sample of samples) {
    const frame = frameAt(sample);
    const halfWidth = sample.widthM * 0.5;
    const innerBase = add(
      sample.positionM,
      scale(frame.left, sign * (halfWidth + innerOffsetM)),
    );
    const outerBase = add(
      sample.positionM,
      scale(frame.left, sign * (halfWidth + outerOffsetM)),
    );
    // Drop the whole strip slightly below the road edge. The inner lip then
    // reads as a shoulder instead of z-fighting with the asphalt.
    const inner: Vec3 = [
      innerBase[0],
      innerBase[1] - RUNOFF_EDGE_DROP_M,
      innerBase[2],
    ];
    const outer: Vec3 = [
      outerBase[0],
      outerBase[1] - RUNOFF_EDGE_DROP_M,
      outerBase[2],
    ];
    mesh.positions.push(...inner, ...outer);
    const v = sample.sM / RUNOFF_TEXTURE_METERS;
    mesh.uvs.push(0, v, 1, v);
  }

  for (let row = 0; row < samples.length - 1; row += 1) {
    const inner = row * 2;
    const outer = inner + 1;
    const nextInner = inner + 2;
    const nextOuter = inner + 3;
    if (side === "left") {
      mesh.indices.push(inner, nextInner, outer);
      mesh.indices.push(outer, nextInner, nextOuter);
    } else {
      mesh.indices.push(inner, outer, nextInner);
      mesh.indices.push(outer, nextOuter, nextInner);
    }
  }
}

function addPitLane(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  pitLane: TrackPitLane,
): void {
  const lengthM = samples[samples.length - 1]?.sM ?? 0;
  const ranges =
    pitLane.entrySM <= pitLane.exitSM
      ? [[pitLane.entrySM, pitLane.exitSM]]
      : [
          [pitLane.entrySM, lengthM],
          [0, pitLane.exitSM],
        ];
  for (const range of ranges) {
    const [startS, endS] = range;
    if (startS === undefined || endS === undefined || endS <= startS) {
      continue;
    }
    const rows = samplesForRange(samples, startS, endS);
    addOffsetStrip(
      mesh,
      rows,
      trackSideSign(pitLane.side) * pitLane.offsetM,
      pitLane.widthM,
      PIT_SURFACE_LIFT_M,
    );
  }
}

function addPitBoxes(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  pitLane: TrackPitLane,
): void {
  const lengthM = samples[samples.length - 1]?.sM ?? 0;
  for (const box of pitLane.boxes) {
    const startS = Math.max(0, box.sM - PIT_BOX_HALF_LENGTH_M);
    const endS = Math.min(lengthM, box.sM + PIT_BOX_HALF_LENGTH_M);
    if (endS <= startS) {
      continue;
    }
    const rows = samplesForRange(samples, startS, endS);
    addOffsetStrip(
      mesh,
      rows,
      box.offsetM,
      PIT_BOX_HALF_WIDTH_M * 2,
      PIT_BOX_SURFACE_LIFT_M,
    );
  }
}

function addOffsetStrip(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  centreOffsetM: number,
  widthM: number,
  liftM: number,
): void {
  const halfWidthM = widthM * 0.5;
  const baseIndex = mesh.positions.length / 3;
  for (const sample of samples) {
    const frame = frameAt(sample);
    const centre = add(
      sample.positionM,
      scale(frame.left, centreOffsetM),
    );
    const left = add(centre, scale(frame.left, halfWidthM));
    const right = add(centre, scale(frame.left, -halfWidthM));
    mesh.positions.push(left[0], left[1] + liftM, left[2]);
    mesh.positions.push(right[0], right[1] + liftM, right[2]);
    const v = sample.sM / 4;
    mesh.uvs.push(0, v, 1, v);
  }

  for (let row = 0; row < samples.length - 1; row += 1) {
    const left = baseIndex + row * 2;
    const right = left + 1;
    const nextLeft = left + 2;
    const nextRight = left + 3;
    mesh.indices.push(left, nextLeft, right);
    mesh.indices.push(right, nextLeft, nextRight);
  }
}

function addKerb(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  kerb: TrackKerb,
): void {
  const sign = kerb.side === "left" ? 1 : -1;
  const rows = samples.filter(
    (sample) => sample.sM >= kerb.sStartM && sample.sM <= kerb.sEndM,
  );
  if (rows.length < 2) {
    return;
  }

  for (const sample of rows) {
    const frame = frameAt(sample);
    const halfWidth = sample.widthM * 0.5;
    const innerBase = add(
      sample.positionM,
      scale(frame.left, sign * halfWidth),
    );
    const outerBase = add(
      sample.positionM,
      scale(frame.left, sign * (halfWidth + kerb.widthM)),
    );
    const innerTop = add(innerBase, scale(UP, kerb.heightM));
    const outerTop = add(outerBase, scale(UP, kerb.heightM));
    mesh.positions.push(
      ...innerBase,
      ...innerTop,
      ...outerBase,
      ...outerTop,
    );
    const v = sample.sM / KERB_TEXTURE_METERS;
    mesh.uvs.push(0, v, 0, v, 1, v, 1, v);
  }

  for (let row = 0; row < rows.length - 1; row += 1) {
    const base = row * 4;
    const next = base + 4;
    const innerBase = base;
    const innerTop = base + 1;
    const outerBase = base + 2;
    const outerTop = base + 3;
    const nextInnerBase = next;
    const nextInnerTop = next + 1;
    const nextOuterBase = next + 2;
    const nextOuterTop = next + 3;

    // Top strip.
    mesh.indices.push(innerTop, nextInnerTop, outerTop);
    mesh.indices.push(outerTop, nextInnerTop, nextOuterTop);
    // Road-edge face.
    mesh.indices.push(innerBase, innerTop, nextInnerBase);
    mesh.indices.push(innerTop, nextInnerTop, nextInnerBase);
    // Outside face.
    mesh.indices.push(outerBase, nextOuterBase, outerTop);
    mesh.indices.push(outerTop, nextOuterBase, nextOuterTop);
  }
}

function addWall(
  mesh: MutableMesh,
  samples: readonly TrackSample[],
  wall: TrackWall,
): void {
  const sign = wall.side === "left" ? 1 : -1;
  const rows = samples.filter(
    (sample) => sample.sM >= wall.sStartM && sample.sM <= wall.sEndM,
  );
  if (rows.length < 2) {
    return;
  }

  for (const sample of rows) {
    const frame = frameAt(sample);
    const offset = sample.widthM * 0.5 + wall.offsetM;
    const base = add(sample.positionM, scale(frame.left, sign * offset));
    const top = add(base, scale(UP, wall.heightM));
    mesh.positions.push(...base, ...top);
    const v = sample.sM / 4;
    mesh.uvs.push(0, v, 0, v);
  }

  for (let row = 0; row < rows.length - 1; row += 1) {
    const base = row * 2;
    const top = base + 1;
    const nextBase = base + 2;
    const nextTop = base + 3;
    mesh.indices.push(base, top, nextBase);
    mesh.indices.push(top, nextTop, nextBase);
  }
}

export function buildTrackMesh(track: TrackDefinition): TrackMeshSet {
  const sampling = sampleTrackSpline(track.spline, track.closed);
  const samples = sampling.samples;

  // Keep one collider section per authored surface zone. Rapier can then
  // report the exact surface under each wheel without a second spatial query.
  const road: TrackMeshSection[] = [];
  const runoff: TrackRunoffSection[] = [];
  for (const zone of track.surfaces) {
    const rows = samplesForRange(samples, zone.sStartM, zone.sEndM);
    if (rows.length < 2) {
      continue;
    }

    const roadMesh = createMutableMesh();
    addRoad(roadMesh, rows);
    road.push({ surface: zone.surface, mesh: toMeshData(roadMesh) });

    for (const side of ["left", "right"] as const) {
      const shoulder = createMutableMesh();
      addRunoff(
        shoulder,
        rows,
        side,
        0,
        RUNOFF_SHOULDER_WIDTH_M,
      );
      runoff.push({
        surface: "gravel",
        side,
        sStartM: zone.sStartM,
        sEndM: zone.sEndM,
        mesh: toMeshData(shoulder),
      });

      const grass = createMutableMesh();
      addRunoff(
        grass,
        rows,
        side,
        RUNOFF_SHOULDER_WIDTH_M,
        RUNOFF_SHOULDER_WIDTH_M + RUNOFF_GRASS_WIDTH_M,
      );
      runoff.push({
        surface: "grass",
        side,
        sStartM: zone.sStartM,
        sEndM: zone.sEndM,
        mesh: toMeshData(grass),
      });
    }
  }

  const kerbs = createMutableMesh();
  for (const kerb of track.kerbs) {
    addKerb(kerbs, samples, kerb);
  }

  const walls = createMutableMesh();
  for (const wall of track.walls) {
    addWall(walls, samples, wall);
  }

  const pitLane = createMutableMesh();
  const pitBoxes = createMutableMesh();
  if (track.pitLane) {
    addPitLane(pitLane, samples, track.pitLane);
    addPitBoxes(pitBoxes, samples, track.pitLane);
  }

  return {
    lengthM: sampling.lengthM,
    samples,
    road,
    runoff,
    pitLane: [
      {
        surface: "concrete",
        mesh: toMeshData(pitLane),
      },
    ],
    pitBoxes: [
      {
        surface: "concrete",
        mesh: toMeshData(pitBoxes),
      },
    ],
    kerbs: [
      {
        surface: "kerb",
        mesh: toMeshData(kerbs),
      },
    ],
    walls: [
      {
        surface: "concrete",
        mesh: toMeshData(walls),
      },
    ],
  };
}

function samplesForRange(
  samples: readonly TrackSample[],
  startS: number,
  endS: number,
): TrackSample[] {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || endS <= startS) {
    return [];
  }
  if (startS <= first.sM + 1e-6 && endS >= last.sM - 1e-6) {
    return [...samples];
  }

  const rows: TrackSample[] = [];
  rows.push(
    startS <= first.sM + 1e-6
      ? first
      : interpolateSampleAt(samples, startS),
  );
  for (const sample of samples) {
    if (sample.sM > startS + 1e-6 && sample.sM < endS - 1e-6) {
      rows.push(sample);
    }
  }
  if (endS < last.sM - 1e-6) {
    rows.push(interpolateSampleAt(samples, endS));
  } else if (last.sM > (rows[rows.length - 1]?.sM ?? -Infinity) + 1e-6) {
    rows.push(last);
  }
  return rows;
}

function interpolateSampleAt(
  samples: readonly TrackSample[],
  sM: number,
): TrackSample {
  let afterIndex = samples.findIndex((sample) => sample.sM >= sM);
  if (afterIndex < 0) {
    afterIndex = samples.length - 1;
  }
  const after = samples[afterIndex] ?? samples[samples.length - 1];
  const before = samples[Math.max(0, afterIndex - 1)] ?? after;
  if (!after || !before) {
    throw new Error("trackMesh: cannot interpolate an empty sample set.");
  }
  const span = after.sM - before.sM;
  const fraction = span > 1e-9 ? (sM - before.sM) / span : 0;
  return {
    sM,
    positionM: lerpVec3(before.positionM, after.positionM, fraction),
    tangentM: normalize(
      lerpVec3(before.tangentM, after.tangentM, fraction),
    ),
    widthM: before.widthM + (after.widthM - before.widthM) * fraction,
    bankingRad:
      before.bankingRad +
      (after.bankingRad - before.bankingRad) * fraction,
  };
}

export function trackSideSign(side: TrackSide): number {
  return side === "left" ? 1 : -1;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(value: Vec3, scalar: number): Vec3 {
  return [value[0] * scalar, value[1] * scalar, value[2] * scalar];
}

function lerpVec3(a: Vec3, b: Vec3, fraction: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * fraction,
    a[1] + (b[1] - a[1]) * fraction,
    a[2] + (b[2] - a[2]) * fraction,
  ];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function length(value: Vec3): number {
  return Math.sqrt(
    value[0] * value[0] + value[1] * value[1] + value[2] * value[2],
  );
}

function normalize(value: Vec3): Vec3 {
  const magnitude = length(value);
  return magnitude < 1e-9
    ? [0, 1, 0]
    : [
        value[0] / magnitude,
        value[1] / magnitude,
        value[2] / magnitude,
      ];
}
