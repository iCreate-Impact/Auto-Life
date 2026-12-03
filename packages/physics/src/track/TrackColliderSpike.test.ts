import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { initVehiclePhysics } from "../sim/RapierVehicleSimulation";

const SIM_DT_SECONDS = 1 / 120;
const BANKING_RAD = (12 * Math.PI) / 180;
const ROAD_HALF_WIDTH_M = 7;
const ROAD_START_Z_M = -150;
const ROAD_END_Z_M = 150;
const ROAD_SEGMENTS = 150;
const TRIMESH_FLAGS = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES;

interface MeshData {
  vertices: Float32Array;
  indices: Uint32Array;
}

function createBankedRoadMesh(): MeshData {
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

function createFlatRoadMesh(
  zStart: number,
  zEnd: number,
  halfWidth: number,
  segments: number,
  y = 0,
): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  const step = (zEnd - zStart) / segments;
  for (let row = 0; row <= segments; row += 1) {
    const z = zStart + row * step;
    vertices.push(-halfWidth, y, z);
    vertices.push(halfWidth, y, z);
  }
  for (let row = 0; row < segments; row += 1) {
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

function createCurvedBankedMesh(
  innerRadiusM: number,
  outerRadiusM: number,
  segments: number,
  bankingRad: number,
): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  const slope = Math.tan(bankingRad);
  const rows = segments + 1;
  for (let row = 0; row < rows; row += 1) {
    const angle = (row / segments) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    vertices.push(
      innerRadiusM * cos,
      0,
      innerRadiusM * sin,
    );
    vertices.push(
      outerRadiusM * cos,
      (outerRadiusM - innerRadiusM) * slope,
      outerRadiusM * sin,
    );
  }
  for (let row = 0; row < segments; row += 1) {
    const inner = row * 2;
    const outer = inner + 1;
    const nextInner = inner + 2;
    const nextOuter = inner + 3;
    indices.push(inner, nextInner, outer);
    indices.push(outer, nextInner, nextOuter);
  }
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}

function createCrestRoadMesh(
  zStart: number,
  zEnd: number,
  halfWidth: number,
  segments: number,
  heightAt: (z: number) => number,
): MeshData {
  const vertices: number[] = [];
  const indices: number[] = [];
  const step = (zEnd - zStart) / segments;
  for (let row = 0; row <= segments; row += 1) {
    const z = zStart + row * step;
    const y = heightAt(z);
    vertices.push(-halfWidth, y, z);
    vertices.push(halfWidth, y, z);
  }
  for (let row = 0; row < segments; row += 1) {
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

function addTrimesh(
  world: RAPIER.World,
  mesh: MeshData,
): RAPIER.Collider {
  const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  return world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      mesh.vertices,
      mesh.indices,
      TRIMESH_FLAGS,
    )
      .setFriction(1)
      .setRestitution(0),
    roadBody,
  );
}

function addBody(
  world: RAPIER.World,
  translation: { x: number; y: number; z: number },
  velocity: { x: number; y: number; z: number },
): RAPIER.RigidBody {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(translation.x, translation.y, translation.z)
      .setLinvel(velocity.x, velocity.y, velocity.z)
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
  return body;
}

function createWorld(): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = SIM_DT_SECONDS;
  world.numSolverIterations = 12;
  return world;
}

describe("banked track collider spike", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("keeps a 70 m/s car-sized body on a banked trimesh", () => {
    const world = createWorld();
    addTrimesh(world, createBankedRoadMesh());
    const body = addBody(
      world,
      { x: 0, y: 1, z: ROAD_START_Z_M + 20 },
      { x: 0, y: 0, z: 70 },
    );

    let minimumClearanceM = Infinity;
    for (let tick = 0; tick < 240; tick += 1) {
      world.step();
      const position = body.translation();
      const surface = position.x * Math.tan(BANKING_RAD);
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
    expect(minimumClearanceM).toBeGreaterThan(-0.2);
    expect(minimumClearanceM).toBeLessThan(2);
    expect(Number.isFinite(finalVelocity.x)).toBe(true);
    expect(Number.isFinite(finalVelocity.y)).toBe(true);
    expect(Number.isFinite(finalVelocity.z)).toBe(true);

    world.free();
  }, 30_000);

  it("crosses a 2 m overlapped seam between two trimesh segments at 70 m/s", () => {
    const world = createWorld();
    addTrimesh(world, createFlatRoadMesh(-150, 1, 7, 151));
    addTrimesh(world, createFlatRoadMesh(-1, 150, 7, 151));
    const body = addBody(
      world,
      { x: 0, y: 0.5, z: -40 },
      { x: 0, y: 0, z: 70 },
    );

    let maxAbsVerticalVelocityMs = 0;
    let minimumClearanceM = Infinity;
    for (let tick = 0; tick < 180; tick += 1) {
      world.step();
      const position = body.translation();
      const velocity = body.linvel();
      minimumClearanceM = Math.min(
        minimumClearanceM,
        position.y - 0,
      );
      if (tick > 20) {
        maxAbsVerticalVelocityMs = Math.max(
          maxAbsVerticalVelocityMs,
          Math.abs(velocity.y),
        );
      }
      expect(Number.isFinite(position.y)).toBe(true);
    }
    const finalPosition = body.translation();
    expect(finalPosition.z).toBeGreaterThan(0);
    expect(body.linvel().z).toBeGreaterThan(40);
    expect(maxAbsVerticalVelocityMs).toBeLessThan(0.5);
    expect(minimumClearanceM).toBeGreaterThan(-0.2);

    world.free();
  }, 30_000);

  it("follows a 12 degree banked curved section at 70 m/s", () => {
    const world = createWorld();
    const innerRadiusM = 40;
    const outerRadiusM = 54;
    const centerRadiusM = 47;
    const bankingRad = (12 * Math.PI) / 180;
    const surfaceAt = (radiusM: number) =>
      (radiusM - innerRadiusM) * Math.tan(bankingRad);
    addTrimesh(
      world,
      createCurvedBankedMesh(
        innerRadiusM,
        outerRadiusM,
        180,
        bankingRad,
      ),
    );
    const body = addBody(
      world,
      { x: centerRadiusM, y: surfaceAt(centerRadiusM) + 0.5, z: 0 },
      { x: 0, y: 0, z: 70 },
    );

    let maxAbsVerticalVelocityMs = 0;
    let maxRadiusErrorM = 0;
    let minimumClearanceM = Infinity;
    for (let tick = 0; tick < 480; tick += 1) {
      const position = body.translation();
      const velocity = body.linvel();
      const radiusM = Math.hypot(position.x, position.z);
      const angle = Math.atan2(position.z, position.x);
      const radialX = Math.cos(angle);
      const radialZ = Math.sin(angle);
      const tangentX = -Math.sin(angle);
      const tangentZ = Math.cos(angle);
      const radialCorrectionMs =
        (centerRadiusM - radiusM) * 2;
      body.setLinvel(
        {
          x: tangentX * 70 + radialX * radialCorrectionMs,
          y: velocity.y,
          z: tangentZ * 70 + radialZ * radialCorrectionMs,
        },
        true,
      );
      world.step();
      const nextPosition = body.translation();
      const nextVelocity = body.linvel();
      const nextRadiusM = Math.hypot(
        nextPosition.x,
        nextPosition.z,
      );
      maxRadiusErrorM = Math.max(
        maxRadiusErrorM,
        Math.abs(nextRadiusM - centerRadiusM),
      );
      maxAbsVerticalVelocityMs = Math.max(
        maxAbsVerticalVelocityMs,
        Math.abs(nextVelocity.y),
      );
      minimumClearanceM = Math.min(
        minimumClearanceM,
        nextPosition.y - surfaceAt(nextRadiusM),
      );
      expect(Number.isFinite(nextPosition.y)).toBe(true);
    }
    expect(maxRadiusErrorM).toBeLessThan(2);
    expect(maxAbsVerticalVelocityMs).toBeLessThan(3);
    expect(minimumClearanceM).toBeGreaterThan(-0.2);
    expect(minimumClearanceM).toBeLessThan(1.5);

    world.free();
  }, 30_000);

  it("crosses a crest and lands on the same trimesh at 70 m/s", () => {
    const world = createWorld();
    const crestHeightM = 2;
    const crestSigmaM = 20;
    const heightAt = (z: number) =>
      crestHeightM * Math.exp(-((z / crestSigmaM) ** 2));
    addTrimesh(
      world,
      createCrestRoadMesh(-150, 300, 7, 450, heightAt),
    );
    const body = addBody(
      world,
      { x: 0, y: heightAt(-100) + 0.5, z: -100 },
      { x: 0, y: 0, z: 70 },
    );

    let maximumAirborneM = 0;
    let minimumClearanceM = Infinity;
    let maxAbsVerticalVelocityMs = 0;
    for (let tick = 0; tick < 540; tick += 1) {
      world.step();
      const position = body.translation();
      const velocity = body.linvel();
      const surface = heightAt(position.z);
      const clearance = position.y - surface;
      maximumAirborneM = Math.max(maximumAirborneM, clearance);
      minimumClearanceM = Math.min(minimumClearanceM, clearance);
      maxAbsVerticalVelocityMs = Math.max(
        maxAbsVerticalVelocityMs,
        Math.abs(velocity.y),
      );
      expect(Number.isFinite(position.y)).toBe(true);
    }
    const finalPosition = body.translation();
    const finalSurface = heightAt(finalPosition.z);
    expect(maximumAirborneM).toBeGreaterThan(0.2);
    expect(minimumClearanceM).toBeGreaterThan(-0.5);
    expect(finalPosition.y - finalSurface).toBeGreaterThan(-0.2);
    expect(finalPosition.y - finalSurface).toBeLessThan(2);

    world.free();
  }, 30_000);

  it("crosses a 6 cm road-to-kerb step at 65 m/s", () => {
    const world = createWorld();
    addTrimesh(world, createFlatRoadMesh(-80, 80, 20, 160));
    const kerbBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed(),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.5, 0.03, 80)
        .setTranslation(7.5, 0.03, 0)
        .setFriction(1)
        .setRestitution(0),
      kerbBody,
    );
    const angleRad = (12 * Math.PI) / 180;
    const body = addBody(
      world,
      { x: -5, y: 0.5, z: -30 },
      {
        x: 65 * Math.sin(angleRad),
        y: 0,
        z: 65 * Math.cos(angleRad),
      },
    );

    let maxAbsVerticalVelocityMs = 0;
    let minimumClearanceM = Infinity;
    for (let tick = 0; tick < 192; tick += 1) {
      world.step();
      const position = body.translation();
      const velocity = body.linvel();
      const surface = position.x >= 7 && position.x <= 8 ? 0.06 : 0;
      minimumClearanceM = Math.min(
        minimumClearanceM,
        position.y - surface,
      );
      if (tick > 20) {
        maxAbsVerticalVelocityMs = Math.max(
          maxAbsVerticalVelocityMs,
          Math.abs(velocity.y),
        );
      }
      expect(Number.isFinite(position.y)).toBe(true);
    }
    expect(maxAbsVerticalVelocityMs).toBeLessThan(8);
    expect(minimumClearanceM).toBeGreaterThan(-0.4);

    world.free();
  }, 30_000);
});
