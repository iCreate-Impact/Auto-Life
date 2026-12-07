import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import {
  PLACEHOLDER_TRACK,
  SOLARIA_GP,
  buildTrackMesh,
  createDefaultSetup,
  createSimTelemetry,
  PROTOTYPE_CAR_DEFINITION,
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

  it("adds a drivable pit ribbon and identifies wall colliders", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const { surfaceByColliderHandle, wallColliderHandles } =
      createTrackColliders(world, SOLARIA_GP);
    world.step();
    const mesh = buildTrackMesh(SOLARIA_GP);
    expect(wallColliderHandles.size).toBeGreaterThan(0);
    expect(
      [...wallColliderHandles].every(
        (handle) => surfaceByColliderHandle.get(handle) === "concrete",
      ),
    ).toBe(true);

    const pit = mesh.pitLane[0];
    expect(pit).toBeTruthy();
    if (pit && pit.mesh.positions.length >= 3) {
      const x = pit.mesh.positions[0] ?? 0;
      const y = pit.mesh.positions[1] ?? 0;
      const z = pit.mesh.positions[2] ?? 0;
      expect(castSurface(world, surfaceByColliderHandle, [x, y + 3, z])).toBe(
        "concrete",
      );
    }
    expect(mesh.pitBoxes[0]?.mesh.indices.length).toBeGreaterThan(0);
    world.free();
  });

  it("supports elevation-aware runoff and a bounds-sized fallback", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const { surfaceByColliderHandle } = createTrackColliders(world, SOLARIA_GP);
    world.step();
    const mesh = buildTrackMesh(SOLARIA_GP);
    const highest = mesh.samples.reduce((best, sample) =>
      sample.positionM[1] > best.positionM[1] ? sample : best,
    );

    let foundElevatedGrass = false;
    for (const section of mesh.runoff) {
      if (section.surface !== "grass") {
        continue;
      }
      const positions = section.mesh.positions;
      for (let index = 0; index < positions.length; index += 3) {
        const y = positions[index + 1] ?? 0;
        if (y < highest.positionM[1] - 2) {
          continue;
        }
        const hit = castHit(world, surfaceByColliderHandle, [
          positions[index] ?? 0,
          y + 3,
          positions[index + 2] ?? 0,
        ]);
        if (
          hit?.surface === "grass" &&
          hit.pointY > highest.positionM[1] - 2
        ) {
          foundElevatedGrass = true;
          break;
        }
      }
      if (foundElevatedGrass) {
        break;
      }
    }
    expect(foundElevatedGrass).toBe(true);

    // The west end of Solaria GP is outside the old 2 km origin-centred slab.
    expect(castSurface(world, surfaceByColliderHandle, [-1400, 2, 0])).toBe(
      "grass",
    );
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

function castSurface(
  world: RAPIER.World,
  surfaces: ReadonlyMap<number, TrackSurfaceKind>,
  origin: readonly [number, number, number],
): TrackSurfaceKind | null {
  return castHit(world, surfaces, origin)?.surface ?? null;
}

function castHit(
  world: RAPIER.World,
  surfaces: ReadonlyMap<number, TrackSurfaceKind>,
  origin: readonly [number, number, number],
): { surface: TrackSurfaceKind; pointY: number } | null {
  const ray = new RAPIER.Ray(
    { x: origin[0], y: origin[1], z: origin[2] },
    { x: 0, y: -1, z: 0 },
  );
  const hit = world.castRay(ray, 20, true);
  if (!hit) {
    return null;
  }
  const surface = surfaces.get(hit.collider.handle);
  if (!surface) {
    return null;
  }
  const point = ray.pointAt(hit.timeOfImpact);
  return { surface, pointY: point.y };
}
