import {
  createDefaultSetup,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  type CarSetup,
  type InputFrame,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

const CAR = PROTOTYPE_CAR_DEFINITION;
const DEFAULT_SETUP = createDefaultSetup(CAR);

type InputAtTick = (tick: number) => Partial<InputFrame>;
type Metric = (simulation: RapierVehicleSimulation) => number;

function variant(patch: Partial<CarSetup>): CarSetup {
  return { ...structuredClone(DEFAULT_SETUP), ...patch };
}

function tireVariant(
  patch: Partial<CarSetup["tire"]>,
): CarSetup {
  return variant({ tire: { ...DEFAULT_SETUP.tire, ...patch } });
}

function suspensionVariant(
  patch: Partial<CarSetup["suspension"]>,
): CarSetup {
  return variant({
    suspension: { ...DEFAULT_SETUP.suspension, ...patch },
  });
}

function drivetrainVariant(
  patch: Partial<CarSetup["drivetrain"]>,
): CarSetup {
  return variant({
    drivetrain: { ...DEFAULT_SETUP.drivetrain, ...patch },
  });
}

function aeroVariant(patch: Partial<CarSetup["aero"]>): CarSetup {
  return variant({ aero: { ...DEFAULT_SETUP.aero, ...patch } });
}

function run(
  setup: CarSetup,
  ticks: number,
  inputAtTick: InputAtTick,
  metric: Metric,
): number {
  const simulation = new RapierVehicleSimulation(CAR, setup);
  try {
    for (let tick = 1; tick <= ticks; tick += 1) {
      simulation.setInput(
        sanitizeInputFrame(inputAtTick(tick), tick),
      );
      simulation.step();
    }
    return metric(simulation);
  } finally {
    simulation.dispose();
  }
}

function speed(simulation: RapierVehicleSimulation): number {
  const state = simulation.getDeterministicState();
  return Math.hypot(state.linearVelocity[0], state.linearVelocity[2]);
}

function yawRate(simulation: RapierVehicleSimulation): number {
  return Math.abs(simulation.getDeterministicState().angularVelocity[1]);
}

function bodyHeight(simulation: RapierVehicleSimulation): number {
  return simulation.getDeterministicState().position[1];
}

function frontLoad(simulation: RapierVehicleSimulation): number {
  const state = simulation.getDebugState();
  return (
    (state.wheels[0]?.normalLoadN ?? 0) +
    (state.wheels[1]?.normalLoadN ?? 0)
  );
}

function rearLoad(simulation: RapierVehicleSimulation): number {
  const state = simulation.getDebugState();
  return (
    (state.wheels[2]?.normalLoadN ?? 0) +
    (state.wheels[3]?.normalLoadN ?? 0)
  );
}

const straight: InputAtTick = () => ({ throttle: 1 });
const corner: InputAtTick = (tick) =>
  tick < 150
    ? { throttle: 1 }
    : { throttle: 0.55, steer: 0.42 };
const brakeTurn: InputAtTick = (tick) =>
  tick < 180
    ? { throttle: 1 }
    : { brake: 0.8, steer: 0.35 };
const coastTurn: InputAtTick = (tick) =>
  tick < 180
    ? { throttle: 1 }
    : { throttle: 0, steer: 0.35 };

interface Case {
  name: string;
  setup: CarSetup;
  ticks: number;
  input: InputAtTick;
  metric: Metric;
  threshold: number;
}

const cases: Case[] = [
  {
    name: "tire.compound",
    setup: tireVariant({ compound: "street" }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "tire.pressureKPa.front",
    setup: tireVariant({
      pressureKPa: {
        ...DEFAULT_SETUP.tire.pressureKPa,
        front: 260,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "tire.pressureKPa.rear",
    setup: tireVariant({
      pressureKPa: {
        ...DEFAULT_SETUP.tire.pressureKPa,
        rear: 250,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "tire.camberDeg.front",
    setup: tireVariant({
      camberDeg: {
        ...DEFAULT_SETUP.tire.camberDeg,
        front: -3.5,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "tire.camberDeg.rear",
    setup: tireVariant({
      camberDeg: {
        ...DEFAULT_SETUP.tire.camberDeg,
        rear: -3,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "tire.toeDeg.front",
    setup: tireVariant({
      toeDeg: { ...DEFAULT_SETUP.tire.toeDeg, front: 0.5 },
    }),
    ticks: 360,
    input: straight,
    metric: speed,
    threshold: 1e-3,
  },
  {
    name: "tire.toeDeg.rear",
    setup: tireVariant({
      toeDeg: { ...DEFAULT_SETUP.tire.toeDeg, rear: 0.5 },
    }),
    ticks: 360,
    input: straight,
    metric: speed,
    threshold: 1e-3,
  },
  {
    name: "suspension.springRateNPerM.front",
    setup: suspensionVariant({
      springRateNPerM: {
        ...DEFAULT_SETUP.suspension.springRateNPerM,
        front: 25000,
      },
    }),
    ticks: 240,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-3,
  },
  {
    name: "suspension.springRateNPerM.rear",
    setup: suspensionVariant({
      springRateNPerM: {
        ...DEFAULT_SETUP.suspension.springRateNPerM,
        rear: 25000,
      },
    }),
    ticks: 240,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-3,
  },
  {
    name: "suspension.damperCompressionNsPerM.front",
    setup: suspensionVariant({
      damperCompressionNsPerM: {
        ...DEFAULT_SETUP.suspension.damperCompressionNsPerM,
        front: 500,
      },
    }),
    ticks: 40,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-4,
  },
  {
    name: "suspension.damperCompressionNsPerM.rear",
    setup: suspensionVariant({
      damperCompressionNsPerM: {
        ...DEFAULT_SETUP.suspension.damperCompressionNsPerM,
        rear: 500,
      },
    }),
    ticks: 40,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-4,
  },
  {
    name: "suspension.damperReboundNsPerM.front",
    setup: suspensionVariant({
      damperReboundNsPerM: {
        ...DEFAULT_SETUP.suspension.damperReboundNsPerM,
        front: 500,
      },
    }),
    ticks: 240,
    input: brakeTurn,
    metric: bodyHeight,
    threshold: 1e-4,
  },
  {
    name: "suspension.damperReboundNsPerM.rear",
    setup: suspensionVariant({
      damperReboundNsPerM: {
        ...DEFAULT_SETUP.suspension.damperReboundNsPerM,
        rear: 500,
      },
    }),
    ticks: 240,
    input: brakeTurn,
    metric: bodyHeight,
    threshold: 1e-4,
  },
  {
    name: "suspension.antiRollBarNPerM.front",
    setup: suspensionVariant({
      antiRollBarNPerM: {
        ...DEFAULT_SETUP.suspension.antiRollBarNPerM,
        front: 40000,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "suspension.antiRollBarNPerM.rear",
    setup: suspensionVariant({
      antiRollBarNPerM: {
        ...DEFAULT_SETUP.suspension.antiRollBarNPerM,
        rear: 40000,
      },
    }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "suspension.rideHeightM.front",
    setup: suspensionVariant({
      rideHeightM: {
        ...DEFAULT_SETUP.suspension.rideHeightM,
        front: 0.06,
      },
    }),
    ticks: 240,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-3,
  },
  {
    name: "suspension.rideHeightM.rear",
    setup: suspensionVariant({
      rideHeightM: {
        ...DEFAULT_SETUP.suspension.rideHeightM,
        rear: 0.06,
      },
    }),
    ticks: 240,
    input: () => ({}),
    metric: bodyHeight,
    threshold: 1e-3,
  },
  {
    name: "brakes.biasFront",
    setup: variant({ brakes: { biasFront: 0.35 } }),
    ticks: 300,
    input: brakeTurn,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "drivetrain.differentialPreloadNm",
    setup: drivetrainVariant({ differentialPreloadNm: 1200 }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "drivetrain.differentialPowerRampDeg",
    setup: drivetrainVariant({ differentialPowerRampDeg: 5 }),
    ticks: 330,
    input: corner,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "drivetrain.differentialCoastRampDeg",
    setup: drivetrainVariant({ differentialCoastRampDeg: 5 }),
    ticks: 330,
    input: coastTurn,
    metric: yawRate,
    threshold: 1e-4,
  },
  {
    name: "drivetrain.finalDrive",
    setup: drivetrainVariant({ finalDrive: 4.4 }),
    ticks: 360,
    input: straight,
    metric: speed,
    threshold: 1e-3,
  },
  {
    name: "drivetrain.gearRatios",
    setup: drivetrainVariant({
      gearRatios: [4.4, 2.6, 1.8, 1.3, 1, 0.85],
    }),
    ticks: 360,
    input: straight,
    metric: speed,
    threshold: 1e-3,
  },
  {
    name: "aero.frontDownforceSetting",
    setup: aeroVariant({ frontDownforceSetting: 1 }),
    ticks: 600,
    input: straight,
    metric: frontLoad,
    threshold: 1,
  },
  {
    name: "aero.rearDownforceSetting",
    setup: aeroVariant({ rearDownforceSetting: 1 }),
    ticks: 600,
    input: straight,
    metric: rearLoad,
    threshold: 1,
  },
];

describe("setup effect harness", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  }, 30_000);

  it("measures every setup field in a driving scenario", () => {
    const report: string[] = [];
    const ineffective: string[] = [];
    for (const testCase of cases) {
      const baseline = run(
        DEFAULT_SETUP,
        testCase.ticks,
        testCase.input,
        testCase.metric,
      );
      const changed = run(
        testCase.setup,
        testCase.ticks,
        testCase.input,
        testCase.metric,
      );
      const delta = Math.abs(changed - baseline);
      const passed = delta > testCase.threshold;
      if (!passed) {
        ineffective.push(testCase.name);
      }
      report.push(
        `${testCase.name}: baseline=${baseline.toFixed(6)} ` +
          `changed=${changed.toFixed(6)} delta=${delta.toFixed(6)} ` +
          `threshold=${testCase.threshold}`,
      );
      expect(delta, testCase.name).toBeGreaterThan(testCase.threshold);
    }
    // Printed so a reviewer can copy the measured table into the phase report.
    console.log(`setup effect report\n${report.join("\n")}`);
    expect(ineffective).toEqual([]);
  }, 120_000);
});
