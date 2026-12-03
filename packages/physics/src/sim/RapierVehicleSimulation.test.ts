import {
  createSimSnapshot,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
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
    ).toBeLessThan(0.02);
    expect(
      Math.max(...later.wheels.map((wheel) => wheel.suspensionCompressionM)),
    ).toBeLessThan(0.12);
    expect(
      Math.min(...later.wheels.map((wheel) => wheel.suspensionCompressionM)),
    ).toBeGreaterThan(0.04);

    simulation.dispose();
  });

  it("accelerates, shifts, and brakes without losing wheel contact", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    simulation.setInput(
      sanitizeInputFrame({ throttle: 0.45 }, 1),
    );
    for (let tick = 0; tick < 600; tick += 1) {
      simulation.step();
    }
    const accelerated = snapshotOf(simulation);
    const drive = simulation.getDebugState();

    expect(accelerated.speedMs).toBeGreaterThan(5);
    expect(drive.engineRpm).toBeGreaterThan(1_000);
    expect(accelerated.wheels.every((wheel) => wheel.contact)).toBe(true);

    simulation.setInput(
      sanitizeInputFrame({ throttle: 0.45, shiftUp: true }, 2),
    );
    for (let tick = 0; tick < 20; tick += 1) {
      simulation.step();
    }
    expect(simulation.getDebugState().gear).toBe(2);

    simulation.setInput(sanitizeInputFrame({ brake: 1 }, 3));
    for (let tick = 0; tick < 300; tick += 1) {
      simulation.step();
    }
    const braked = snapshotOf(simulation);
    expect(braked.speedMs).toBeLessThan(accelerated.speedMs);
    expect(Number.isFinite(braked.position[0])).toBe(true);
    expect(Number.isFinite(braked.position[2])).toBe(true);

    simulation.dispose();
  });

  it("selects neutral and reverse with shift-down edges", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    for (let tick = 0; tick < 120; tick += 1) {
      simulation.step();
    }
    const start = snapshotOf(simulation);

    simulation.setInput(sanitizeInputFrame({ shiftDown: true }, 1));
    for (let tick = 0; tick < 20; tick += 1) {
      simulation.step();
    }
    expect(simulation.getDebugState().gear).toBe(0);

    simulation.setInput(sanitizeInputFrame({ shiftDown: true }, 2));
    for (let tick = 0; tick < 20; tick += 1) {
      simulation.step();
    }
    expect(simulation.getDebugState().gear).toBe(-1);

    simulation.setInput(
      sanitizeInputFrame({ throttle: 0.35 }, 3),
    );
    for (let tick = 0; tick < 240; tick += 1) {
      simulation.step();
    }
    const reversed = snapshotOf(simulation);
    expect(reversed.position[2]).toBeLessThan(start.position[2] - 0.5);
    expect(Number.isFinite(reversed.position[2])).toBe(true);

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
