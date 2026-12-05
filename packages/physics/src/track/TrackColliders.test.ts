import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import {
  PLACEHOLDER_TRACK,
  buildTrackMesh,
  createDefaultSetup,
  createSimTelemetry,
  PROTOTYPE_CAR_DEFINITION,
  sampleTrackSpline,
  validateTrackDefinition,
  type TrackDefinition,
  type TrackSurfaceKind,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "../sim/RapierVehicleSimulation";
import { createTrackColliders } from "./TrackColliders";

const CAR = PROTOTYPE_CAR_DEFINITION;
const SETUP = createDefaultSetup(CAR);

describe("track colliders", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("maps road, kerb, wall and grass ray hits to surfaces", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const { surfaceByColliderHandle } = createTrackColliders(
      world,
      PLACEHOLDER_TRACK,
    );
    world.step();
    const mesh = buildTrackMesh(PLACEHOLDER_TRACK);

    expect(castSurface(world, surfaceByColliderHandle, [0, 4, 20])).toBe(
      "asphalt",
    );
    const kerbSample = mesh.samples.find(
      (sample) => sample.sM > 140 && sample.sM < 220,
    );
    expect(kerbSample).toBeTruthy();
    if (kerbSample) {
      const kerbPoint = [
        kerbSample.positionM[0] + kerbSample.widthM * 0.5 + 0.6,
        kerbSample.positionM[1] + 3,
        kerbSample.positionM[2],
      ] as const;
      expect(
        castSurface(world, surfaceByColliderHandle, kerbPoint),
      ).toBe("kerb");
    }
    expect(castSurface(world, surfaceByColliderHandle, [80, 4, 20])).toBe(
      "grass",
    );
    const wall = mesh.walls[0];
    expect(wall).toBeTruthy();
    if (wall && wall.mesh.positions.length >= 3) {
      expect(
        castSurface(world, surfaceByColliderHandle, [
          wall.mesh.positions[0] ?? 0,
          (wall.mesh.positions[1] ?? 0) + 3,
          wall.mesh.positions[2] ?? 0,
        ]),
      ).toBe("concrete");
    }

    world.free();
  });

  it("creates a separate collider for each surface zone", () => {
    const splitTrack = splitSurfaceTrack();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const { surfaceByColliderHandle } = createTrackColliders(world, splitTrack);
    world.step();
    const mesh = buildTrackMesh(splitTrack);

    expect(mesh.road.map((section) => section.surface)).toEqual([
      "asphalt",
      "wetAsphalt",
      "gravel",
      "grass",
      "asphalt",
    ]);
    expect(castAtS(world, surfaceByColliderHandle, mesh, 150)).toBe(
      "wetAsphalt",
    );
    expect(castAtS(world, surfaceByColliderHandle, mesh, 250)).toBe("gravel");
    expect(castAtS(world, surfaceByColliderHandle, mesh, 340)).toBe("grass");
    expect(castAtS(world, surfaceByColliderHandle, mesh, 430)).toBe("asphalt");

    world.free();
  });

  it("keeps the car supported on the sampled track", () => {
    const sim = new RapierVehicleSimulation(CAR, SETUP, undefined, {
      includeWorldObstacles: false,
      track: PLACEHOLDER_TRACK,
    });
    const telemetry = createSimTelemetry();
    try {
      sim.setInput({
        steer: 0,
        throttle: 0.5,
        brake: 0,
        handbrake: false,
        clutch: 0,
        shiftUp: false,
        shiftDown: false,
        gearboxMode: "auto",
        sequence: 1,
      });
      for (let tick = 0; tick < 240; tick += 1) {
        sim.step();
      }
      const state = sim.getDeterministicState();
      sim.writeTelemetry(telemetry);
      expect(Number.isFinite(state.position[1])).toBe(true);
      expect(state.position[1]).toBeGreaterThan(-1);
      expect(state.position[2]).toBeGreaterThan(2);
      expect(
        telemetry.wheels.every((wheel) => wheel.surface === "asphalt"),
      ).toBe(true);
      expect(
        telemetry.wheels.some((wheel) => wheel.normalLoadN > 0),
      ).toBe(true);
    } finally {
      sim.dispose();
    }
  });
});

function splitSurfaceTrack(): TrackDefinition {
  const lengthM = sampleTrackSpline(
    PLACEHOLDER_TRACK.spline,
    PLACEHOLDER_TRACK.closed,
  ).lengthM;
  return validateTrackDefinition({
    ...PLACEHOLDER_TRACK,
    id: "test-surface-split",
    surfaces: [
      { id: "asphalt-start", surface: "asphalt", sStartM: 0, sEndM: 120 },
      { id: "wet", surface: "wetAsphalt", sStartM: 120, sEndM: 220 },
      { id: "gravel", surface: "gravel", sStartM: 220, sEndM: 300 },
      { id: "grass-zone", surface: "grass", sStartM: 300, sEndM: 380 },
      {
        id: "asphalt-return",
        surface: "asphalt",
        sStartM: 380,
        sEndM: lengthM,
      },
    ],
  });
}

function castAtS(
  world: RAPIER.World,
  surfaces: ReadonlyMap<number, TrackSurfaceKind>,
  mesh: ReturnType<typeof buildTrackMesh>,
  sM: number,
): TrackSurfaceKind | null {
  const sample =
    mesh.samples.find((candidate) => candidate.sM >= sM) ??
    mesh.samples[mesh.samples.length - 1];
  if (!sample) {
    return null;
  }
  return castSurface(world, surfaces, [
    sample.positionM[0],
    sample.positionM[1] + 3,
    sample.positionM[2],
  ]);
}

function castSurface(
  world: RAPIER.World,
  surfaces: ReadonlyMap<number, TrackSurfaceKind>,
  origin: readonly [number, number, number],
): TrackSurfaceKind | null {
  const ray = new RAPIER.Ray(
    { x: origin[0], y: origin[1], z: origin[2] },
    { x: 0, y: -1, z: 0 },
  );
  const hit = world.castRay(ray, 20, true);
  if (!hit) {
    return null;
  }
  return surfaces.get(hit.collider.handle) ?? null;
}
