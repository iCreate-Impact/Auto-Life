import {
  createSimSnapshot,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  type CarDefinition,
  type SimSnapshot,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { atan2 } from "../math/trig";
import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

function snapshotOf(simulation: RapierVehicleSimulation): SimSnapshot {
  const snapshot = createSimSnapshot();
  simulation.writeSnapshot(snapshot);
  return snapshot;
}

function stepFor(
  simulation: RapierVehicleSimulation,
  tickCount: number,
): void {
  for (let tick = 0; tick < tickCount; tick += 1) {
    simulation.step();
  }
}

/**
 * Driver-relative heading: positive is a right turn, matching the chase camera.
 * The simulation itself is right-handed, so a right turn is a negative yaw.
 */
function headingRadRightPositive(snapshot: SimSnapshot): number {
  const [x, y, z, w] = snapshot.quaternion;
  const forwardX = 2 * (w * y + x * z);
  const forwardZ = 1 - 2 * (x * x + y * y);
  return atan2(-forwardX, forwardZ);
}

function movingSimulation(): RapierVehicleSimulation {
  const simulation = new RapierVehicleSimulation(
    PROTOTYPE_CAR_DEFINITION,
  );
  simulation.setInput(sanitizeInputFrame({ throttle: 0.35 }, 1));
  stepFor(simulation, 240);
  return simulation;
}

/**
 * Lower redline keeps the auto-shift test in the clear stretch before the
 * static test block at z = 46 m. The gearbox behavior under test is unchanged.
 */
const LOW_REDLINE_CAR: CarDefinition = {
  ...PROTOTYPE_CAR_DEFINITION,
  drivetrain: {
    ...PROTOTYPE_CAR_DEFINITION.drivetrain,
    engine: {
      ...PROTOTYPE_CAR_DEFINITION.drivetrain.engine,
      redlineRpm: 3_500,
    },
  },
};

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

  it("steers left for -1 and right for +1 at speed", () => {
    const left = movingSimulation();
    const right = movingSimulation();
    const leftStart = snapshotOf(left);
    const rightStart = snapshotOf(right);

    left.setInput(
      sanitizeInputFrame({ throttle: 0.35, steer: -1 }, 2),
    );
    right.setInput(
      sanitizeInputFrame({ throttle: 0.35, steer: 1 }, 2),
    );
    stepFor(left, 120);
    stepFor(right, 120);

    const leftTurn = snapshotOf(left);
    const rightTurn = snapshotOf(right);
    const leftHeading = headingRadRightPositive(leftTurn);
    const rightHeading = headingRadRightPositive(rightTurn);

    expect(leftHeading).toBeLessThan(-0.15);
    expect(rightHeading).toBeGreaterThan(0.15);
    expect(leftTurn.yawRateRadS).toBeGreaterThan(0);
    expect(rightTurn.yawRateRadS).toBeLessThan(0);
    expect(leftTurn.position[0]).toBeGreaterThan(
      leftStart.position[0] + 0.05,
    );
    expect(rightTurn.position[0]).toBeLessThan(
      rightStart.position[0] - 0.05,
    );

    for (const wheelIndex of [0, 1]) {
      expect(leftTurn.wheels[wheelIndex]?.steerRad).toBeGreaterThan(0.1);
      expect(rightTurn.wheels[wheelIndex]?.steerRad).toBeLessThan(-0.1);
    }

    left.dispose();
    right.dispose();
  });

  it("auto-shifts up and down by engine rpm", () => {
    const simulation = new RapierVehicleSimulation(LOW_REDLINE_CAR);
    simulation.setInput(sanitizeInputFrame({ throttle: 0.45 }, 1));
    stepFor(simulation, 700);

    const accelerated = simulation.getDebugState();
    expect(accelerated.gear).toBeGreaterThan(1);

    simulation.setInput(sanitizeInputFrame({ brake: 0.8 }, 2));
    let downshifted = false;
    let previousGear = accelerated.gear;
    for (let tick = 0; tick < 1_800; tick += 1) {
      simulation.step();
      const current = simulation.getDebugState();
      if (current.gear >= 1 && current.gear < previousGear) {
        downshifted = true;
        break;
      }
      if (current.gear === -1) {
        break;
      }
      previousGear = current.gear;
    }

    expect(downshifted).toBe(true);

    simulation.dispose();
  });

  it("fires one shift edge exactly once per input sequence", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftUp: true },
        1,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(2);

    // A duplicate frame with the same sequence must not shift again.
    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftUp: true },
        1,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(2);

    simulation.setInput(
      sanitizeInputFrame({ gearboxMode: "manual" }, 2),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(2);

    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftUp: true },
        3,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(3);

    simulation.dispose();
  });

  it("reaches neutral and reverse in manual and sends no torque in neutral", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    stepFor(simulation, 180);
    const start = snapshotOf(simulation);

    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftDown: true },
        1,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(0);

    simulation.setInput(
      sanitizeInputFrame({ gearboxMode: "manual", throttle: 1 }, 2),
    );
    stepFor(simulation, 120);
    const neutral = snapshotOf(simulation);
    expect(simulation.getDebugState().driveTorquePerWheelNm).toBe(0);
    expect(
      Math.abs(neutral.position[2] - start.position[2]),
    ).toBeLessThan(0.1);

    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftDown: true },
        3,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(-1);

    simulation.setInput(
      sanitizeInputFrame({ gearboxMode: "manual", throttle: 0.35 }, 4),
    );
    stepFor(simulation, 240);
    const reversed = snapshotOf(simulation);
    expect(reversed.position[2]).toBeLessThan(neutral.position[2] - 0.5);
    expect(Number.isFinite(reversed.position[2])).toBe(true);

    simulation.dispose();
  });

  it("engages auto reverse with a brake hold and returns to first", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    stepFor(simulation, 180);

    simulation.setInput(sanitizeInputFrame({ brake: 1 }, 1));
    let engaged = false;
    for (let tick = 0; tick < 180; tick += 1) {
      simulation.step();
      if (simulation.getDebugState().gear === -1) {
        engaged = true;
        break;
      }
    }
    expect(engaged).toBe(true);
    const engagedPosition = snapshotOf(simulation).position[2];

    simulation.setInput(sanitizeInputFrame({ throttle: 0.5 }, 2));
    stepFor(simulation, 180);
    const reversed = snapshotOf(simulation);
    expect(reversed.position[2]).toBeLessThan(engagedPosition - 0.3);
    expect(simulation.getDebugState().gear).toBe(-1);

    simulation.setInput(sanitizeInputFrame({ brake: 1 }, 3));
    for (let tick = 0; tick < 900; tick += 1) {
      simulation.step();
      if (snapshotOf(simulation).speedMs < 0.2) {
        break;
      }
    }

    simulation.setInput(sanitizeInputFrame({ throttle: 0.5 }, 4));
    stepFor(simulation, 30);
    expect(simulation.getDebugState().gear).toBe(1);

    simulation.dispose();
  });

  it("blocks a downshift that would exceed the rev limiter", () => {
    const simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
    );
    const redlineRpm =
      PROTOTYPE_CAR_DEFINITION.drivetrain.engine.redlineRpm;

    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", shiftUp: true },
        1,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(2);

    simulation.setInput(
      sanitizeInputFrame({ gearboxMode: "manual", throttle: 1 }, 2),
    );
    let hitLimiter = false;
    for (let tick = 0; tick < 1_800; tick += 1) {
      simulation.step();
      const state = simulation.getDebugState();
      if (state.engineRpm >= redlineRpm) {
        hitLimiter = true;
        expect(state.engineTorqueNm).toBe(0);
        break;
      }
    }
    expect(hitLimiter).toBe(true);
    expect(simulation.getDebugState().gear).toBe(2);

    simulation.setInput(
      sanitizeInputFrame(
        { gearboxMode: "manual", throttle: 1, shiftDown: true },
        3,
      ),
    );
    stepFor(simulation, 20);
    expect(simulation.getDebugState().gear).toBe(2);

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
