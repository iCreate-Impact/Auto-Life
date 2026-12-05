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

export interface TrackMeshSet {
  readonly lengthM: number;
  readonly road: readonly TrackMeshSection[];
  readonly kerbs: readonly TrackMeshSection[];
  readonly walls: readonly TrackMeshSection[];
  readonly samples: readonly TrackSample[];
}

const ROAD_TEXTURE_METERS = 8;
const KERB_TEXTURE_METERS = 2;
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
  const road = createMutableMesh();
  addRoad(road, samples);

  const kerbs = createMutableMesh();
  for (const kerb of track.kerbs) {
    addKerb(kerbs, samples, kerb);
  }

  const walls = createMutableMesh();
  for (const wall of track.walls) {
    addWall(walls, samples, wall);
  }

  return {
    lengthM: sampling.lengthM,
    samples,
    road: [{ surface: "asphalt", mesh: toMeshData(road) }],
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

export function trackSideSign(side: TrackSide): number {
  return side === "left" ? 1 : -1;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(value: Vec3, scalar: number): Vec3 {
  return [value[0] * scalar, value[1] * scalar, value[2] * scalar];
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
