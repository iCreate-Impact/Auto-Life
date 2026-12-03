import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { initVehiclePhysics } from "../sim/RapierVehicleSimulation";

const SIM_DT_SECONDS = 1 / 120;
const BANKING_RAD = (12 * Math.PI) / 180;
const ROAD_HALF_WIDTH_M = 7;
const ROAD_START_Z_M = -150;
const ROAD_END_Z_M = 150;
const ROAD_SEGMENTS = 150;

/**
 * A banked road is the stress case for a circuit collider: the contact normal
 * changes continuously across the surface and a fast car crosses many
 * triangles per tick. This spike decides whether Rapier's trimesh is usable
 * before M2a builds the placeholder circuit on it.
 */
function createBankedRoadMesh(): {
  vertices: Float32Array;
  indices: Uint32Array;
} {
  const vertices: number[] = [];
  const indices: number[] = [];
  const rows = ROAD_SEGMENTS + 1;
  const segmentLength =
    (ROAD_END_Z_M - ROAD_START_Z_M) / ROAD_SEGMENTS;
  const slope = Math.tan(BANKING_RAD);

  for (let row = 0; row < rows; row += 1) {
    const z = ROAD_START_Z_M + row * segmentLength;
    vertices.push(-ROAD_HALF_WIDTH_M, -ROAD_HALF_WIDTH_M * slope, z);
    vertices.push(ROAD_HALF_WIDTH_M, ROAD_HALF_WIDTH_M * slope, z);
  }

  for (let row = 0; row < ROAD_SEGMENTS; row += 1) {
    const left = row * 2;
    const right = left + 1;
    const nextLeft = left + 2;
    const nextRight = left + 3;
    indices.push(left, nextLeft, right);
    indices.push(right, nextLeft, nextRight);
  }

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}

function surfaceHeightM(x: number): number {
  return x * Math.tan(BANKING_RAD);
}

describe("banked track collider spike", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("keeps a 70 m/s car-sized body on a banked trimesh", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = SIM_DT_SECONDS;
    world.numSolverIterations = 12;

    const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const mesh = createBankedRoadMesh();
    world.createCollider(
      RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices)
        .setFriction(1)
        .setRestitution(0),
      roadBody,
    );

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 1, ROAD_START_Z_M + 20)
        .setLinvel(0, 0, 70)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.85, 0.45, 2.0)
        .setMass(1_200)
        .setFriction(1)
        .setRestitution(0),
      body,
    );

    let minimumClearanceM = Infinity;
    for (let tick = 0; tick < 240; tick += 1) {
      world.step();
      const position = body.translation();
      const surface = surfaceHeightM(position.x);
      const clearance = position.y - surface;
      minimumClearanceM = Math.min(minimumClearanceM, clearance);
      expect(Number.isFinite(position.x)).toBe(true);
      expect(Number.isFinite(position.y)).toBe(true);
      expect(Number.isFinite(position.z)).toBe(true);
    }

    const finalPosition = body.translation();
    const finalVelocity = body.linvel();
    expect(finalPosition.z).toBeGreaterThan(
      ROAD_START_Z_M + 100,
    );
    // The body must stay above the road, not tunnel through it. The lower
    // bound allows the chassis half-height plus contact penetration.
    expect(minimumClearanceM).toBeGreaterThan(-0.2);
    expect(minimumClearanceM).toBeLessThan(2);
    expect(Number.isFinite(finalVelocity.x)).toBe(true);
    expect(Number.isFinite(finalVelocity.y)).toBe(true);
    expect(Number.isFinite(finalVelocity.z)).toBe(true);

    world.free();
  }, 30_000);
});
