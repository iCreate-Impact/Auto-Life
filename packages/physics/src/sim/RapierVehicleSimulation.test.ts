import {
  createSimSnapshot,
  PROTOTYPE_CAR_DEFINITION,
  type SimSnapshot,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

function snapshotOf(simulation: RapierVehicleSimulation): SimSnapshot {
  const snapshot = createSimSnapshot();
  simulation.writeSnapshot(snapshot);
  return snapshot;
}

describe("Rapier chassis and raycast suspension", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  }, 30_000);

  it("settles on all four wheels without horizontal drift", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );

    for (let tick = 0; tick < 1_440; tick += 1) {
      simulation.step();
    }
    const settled = snapshotOf(simulation);
    for (let tick = 0; tick < 240; tick += 1) {
      simulation.step();
    }
    const later = snapshotOf(simulation);

    expect(settled.wheels.every((wheel) => wheel.contact)).toBe(true);
    expect(simulation.isSleeping()).toBe(false);
    expect(settled.position[1]).toBeGreaterThan(0.5);
    expect(settled.position[1]).toBeLessThan(0.58);
    expect(
      Math.hypot(settled.linearVelocity[0], settled.linearVelocity[2]),
    ).toBeLessThan(0.01);
    expect(
      Math.hypot(
        later.position[0] - settled.position[0],
        later.position[2] - settled.position[2],
      ),
    ).toBeLessThan(0.001);
    expect(
      Math.max(...later.wheels.map((wheel) => wheel.suspensionCompressionM)),
    ).toBeLessThan(0.12);
    expect(
      Math.min(...later.wheels.map((wheel) => wheel.suspensionCompressionM)),
    ).toBeGreaterThan(0.04);

    simulation.dispose();
  });

  it("produces identical snapshots for two identical runs", () => {
    const first = new RapierVehicleSimulation(PROTOTYPE_CAR_DEFINITION);
    const second = new RapierVehicleSimulation(PROTOTYPE_CAR_DEFINITION);

    for (let tick = 0; tick < 240; tick += 1) {
      first.step();
      second.step();
    }

    expect(snapshotOf(first)).toEqual(snapshotOf(second));

    first.dispose();
    second.dispose();
  });
});
