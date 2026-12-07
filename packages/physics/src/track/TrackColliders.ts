import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import {
  buildTrackMesh,
  type TrackDefinition,
  type TrackSurfaceKind,
} from "@auto-life/shared";

import { atan2, cos, sin } from "../math/trig";

export interface TrackColliderSet {
  readonly surfaceByColliderHandle: ReadonlyMap<number, TrackSurfaceKind>;
  readonly wallColliderHandles: ReadonlySet<number>;
}

const TRIMESH_FLAGS = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES;
const MIN_GRASS_SIZE_M = 2_000;
const GRASS_MARGIN_M = 400;
const GRASS_TOP_Y_M = -0.12;
const GRASS_HALF_THICKNESS_M = 0.5;
const WALL_THICKNESS_M = 0.2;

/**
 * Creates the static circuit colliders used by the vehicle simulation.
 *
 * The road is split into one trimesh per authored surface zone, with Rapier's
 * internal-edge fix enabled. Kerbs and runoff strips are separate trimeshes so
 * the wheel ray can identify the exact surface under it. Walls are a chain of
 * fixed cuboids rather than a thin trimesh, which is more robust for a fast car
 * hitting a barrier. A bounds-sized grass slab sits just below the track as a
 * fallback, but the elevation-aware runoff is what a car actually drives on
 * when it runs wide on a hillside.
 */
export function createTrackColliders(
  world: RAPIER.World,
  track: TrackDefinition,
): TrackColliderSet {
  const surfaceByColliderHandle = new Map<number, TrackSurfaceKind>();
  const wallColliderHandles = new Set<number>();
  const mesh = buildTrackMesh(track);

  const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const section of mesh.road) {
    const collider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        section.mesh.positions,
        section.mesh.indices,
        TRIMESH_FLAGS,
      )
        .setFriction(1)
        .setRestitution(0),
      roadBody,
    );
    surfaceByColliderHandle.set(collider.handle, section.surface);
  }

  const kerbBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const section of mesh.kerbs) {
    if (section.mesh.indices.length === 0) {
      continue;
    }
    const collider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        section.mesh.positions,
        section.mesh.indices,
        TRIMESH_FLAGS,
      )
        .setFriction(1)
        .setRestitution(0),
      kerbBody,
    );
    surfaceByColliderHandle.set(collider.handle, section.surface);
  }

  const runoffBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const section of mesh.runoff) {
    if (section.mesh.indices.length === 0) {
      continue;
    }
    const collider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        section.mesh.positions,
        section.mesh.indices,
        TRIMESH_FLAGS,
      )
        .setFriction(section.surface === "gravel" ? 0.65 : 0.55)
        .setRestitution(0),
      runoffBody,
    );
    surfaceByColliderHandle.set(collider.handle, section.surface);
  }

  const pitBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const section of mesh.pitLane) {
    if (section.mesh.indices.length === 0) {
      continue;
    }
    const collider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        section.mesh.positions,
        section.mesh.indices,
        TRIMESH_FLAGS,
      )
        .setFriction(1)
        .setRestitution(0),
      pitBody,
    );
    surfaceByColliderHandle.set(collider.handle, section.surface);
  }

  // Keep a large fallback slab centred on the authored bounds. The old
  // origin-centred slab left the west end of Solaria GP over a void.
  const bounds = track.boundsM;
  const centreX = (bounds.min[0] + bounds.max[0]) * 0.5;
  const centreZ = (bounds.min[2] + bounds.max[2]) * 0.5;
  const sizeX = Math.max(
    MIN_GRASS_SIZE_M,
    bounds.max[0] - bounds.min[0] + GRASS_MARGIN_M * 2,
  );
  const sizeZ = Math.max(
    MIN_GRASS_SIZE_M,
    bounds.max[2] - bounds.min[2] + GRASS_MARGIN_M * 2,
  );
  const grassBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(
      centreX,
      GRASS_TOP_Y_M - GRASS_HALF_THICKNESS_M,
      centreZ,
    ),
  );
  const grass = world.createCollider(
    RAPIER.ColliderDesc.cuboid(
      sizeX / 2,
      GRASS_HALF_THICKNESS_M,
      sizeZ / 2,
    )
      .setFriction(0.55)
      .setRestitution(0),
    grassBody,
  );
  surfaceByColliderHandle.set(grass.handle, "grass");

  for (const wall of track.walls) {
    const rows = mesh.samples.filter(
      (sample) => sample.sM >= wall.sStartM && sample.sM <= wall.sEndM,
    );
    const sign = wall.side === "left" ? 1 : -1;
    for (let index = 0; index < rows.length - 1; index += 1) {
      const start = rows[index];
      const end = rows[index + 1];
      if (!start || !end) {
        continue;
      }
      const startFrame = frameAt(start);
      const endFrame = frameAt(end);
      const startOffset = start.widthM * 0.5 + wall.offsetM;
      const endOffset = end.widthM * 0.5 + wall.offsetM;
      const startCenter = add(
        start.positionM,
        scale(startFrame.left, sign * startOffset),
      );
      const endCenter = add(
        end.positionM,
        scale(endFrame.left, sign * endOffset),
      );
      const center = scale(add(startCenter, endCenter), 0.5);
      const lengthM = distance(startCenter, endCenter);
      if (lengthM < 0.01) {
        continue;
      }
      const tangent = normalize(subtract(endCenter, startCenter));
      const yaw = atan2(tangent[0], tangent[2]);
      const wallBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(center[0], center[1] + wall.heightM * 0.5, center[2])
          .setRotation({
            x: 0,
            y: sin(yaw * 0.5),
            z: 0,
            w: cos(yaw * 0.5),
          }),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          WALL_THICKNESS_M * 0.5,
          wall.heightM * 0.5,
          lengthM * 0.5 + 0.02,
        )
          .setFriction(0.7)
          .setRestitution(0.05),
        wallBody,
      );
      surfaceByColliderHandle.set(collider.handle, "concrete");
      wallColliderHandles.add(collider.handle);
    }
  }

  return { surfaceByColliderHandle, wallColliderHandles };
}

interface Frame {
  readonly left: readonly [number, number, number];
}

function frameAt(sample: {
  readonly tangentM: readonly [number, number, number];
  readonly bankingRad: number;
}): Frame {
  const tangent = sample.tangentM;
  let left = cross([0, 1, 0], tangent);
  if (length(left) < 1e-6) {
    left = [1, 0, 0];
  } else {
    left = normalize(left);
  }
  const normal = normalize(cross(tangent, left));
  const cosBank = cos(sample.bankingRad);
  const sinBank = sin(sample.bankingRad);
  return {
    left: normalize([
      left[0] * cosBank + normal[0] * sinBank,
      left[1] * cosBank + normal[1] * sinBank,
      left[2] * cosBank + normal[2] * sinBank,
    ]),
  };
}

type Vec3 = readonly [number, number, number];

function add(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtract(a: Vec3, b: Vec3): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(value: Vec3, scalar: number): [number, number, number] {
  return [value[0] * scalar, value[1] * scalar, value[2] * scalar];
}

function cross(a: Vec3, b: Vec3): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function distance(a: Vec3, b: Vec3): number {
  const delta = subtract(a, b);
  return length(delta);
}

function length(value: Vec3): number {
  return Math.sqrt(
    value[0] * value[0] + value[1] * value[1] + value[2] * value[2],
  );
}

function normalize(value: Vec3): [number, number, number] {
  const magnitude = length(value);
  return magnitude < 1e-9
    ? [0, 1, 0]
    : [value[0] / magnitude, value[1] / magnitude, value[2] / magnitude];
}
