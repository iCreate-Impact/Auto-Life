import {
  createDefaultSetup,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  type InputFrame,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  initVehiclePhysics,
  RapierVehicleSimulation,
} from "./RapierVehicleSimulation";

const CAR = PROTOTYPE_CAR_DEFINITION;
const SETUP = createDefaultSetup(CAR);
const CIRCLE_RADIUS_M = 35;
const CENTER_X_M = CIRCLE_RADIUS_M;
const TARGET_SPEED_MS = 16;
const SIM_DT_SECONDS = 1 / 120;
const STINT_LAPS = 10;

interface LapReport {
  lap: number;
  lapTimeSeconds: number;
  speedMs: number;
  radiusM: number;
  surfaceTempC: number;
  coreTempC: number;
  wear01: number;
  pressureKPa: number;
}

/**
 * Reproducible ten-lap stint on the flat Phase 0 ground. The car holds a fixed
 * steer and light throttle around a 35 m circle, so the only changing variables
 * are tire temperature, pressure and wear.
 */
function runFixedStint(
  initialTireTemperatureC: number,
  initialTireWear01: number,
): LapReport[] {
  const sim = new RapierVehicleSimulation(CAR, SETUP, undefined, {
    includeWorldObstacles: false,
    initialSpeedMs: TARGET_SPEED_MS,
    initialTireTemperatureC,
    initialTireWear01,
  });
  let previousTheta = 0;
  let lapStartSeconds = 0;
  let lapsCompleted = 0;
  const reports: LapReport[] = [];
  try {
    for (let tick = 1; tick <= 120 * 180; tick += 1) {
      const input: Partial<InputFrame> = {
        steer: -0.13,
        throttle: 0.16,
        brake: 0,
        gearboxMode: "auto",
      };
      sim.setInput(sanitizeInputFrame(input, tick));
      sim.step();
      const state = sim.getDeterministicState();
      const [x, , z] = state.position;
      const rawTheta = Math.atan2(z, CENTER_X_M - x);
      const theta = rawTheta < 0 ? rawTheta + Math.PI * 2 : rawTheta;
      if (previousTheta > 5 && theta < 1.5) {
        lapsCompleted += 1;
        const lapTimeSeconds = tick * SIM_DT_SECONDS - lapStartSeconds;
        lapStartSeconds = tick * SIM_DT_SECONDS;
        const wheels = state.wheels;
        const mean = (
          select: (wheel: (typeof wheels)[number]) => number,
        ): number =>
          wheels.reduce((sum, wheel) => sum + select(wheel), 0) /
          wheels.length;
        reports.push({
          lap: lapsCompleted,
          lapTimeSeconds,
          speedMs: Math.hypot(
            state.linearVelocity[0],
            state.linearVelocity[2],
          ),
          radiusM: Math.hypot(x - CENTER_X_M, z),
          surfaceTempC: mean((wheel) => wheel.surfaceTempC),
          coreTempC: mean((wheel) => wheel.coreTempC),
          wear01: mean((wheel) => wheel.wear01),
          pressureKPa: mean((wheel) => wheel.pressureKPa),
        });
        if (lapsCompleted >= STINT_LAPS) {
          break;
        }
      }
      previousTheta = theta;
    }
  } finally {
    sim.dispose();
  }
  return reports;
}

describe("stint benchmark", () => {
  beforeAll(async () => {
    await initVehiclePhysics();
  });

  it("measures cold, warm and worn ten-lap stints", () => {
    const cold = runFixedStint(20, 0);
    const warm = runFixedStint(90, 0);
    const worn = runFixedStint(90, 0.5);

    for (const reports of [cold, warm, worn]) {
      expect(reports).toHaveLength(STINT_LAPS);
      expect(reports.map((report) => report.lap)).toEqual(
        Array.from({ length: STINT_LAPS }, (_, index) => index + 1),
      );
      for (const report of reports) {
        expect(Number.isFinite(report.lapTimeSeconds)).toBe(true);
        expect(report.lapTimeSeconds).toBeGreaterThan(0);
        expect(report.speedMs).toBeGreaterThan(0);
        expect(report.surfaceTempC).toBeGreaterThan(20);
        expect(report.wear01).toBeGreaterThanOrEqual(0);
      }
    }

    const coldFirst = cold[0];
    const coldBest = cold[2];
    const warmFirst = warm[0];
    const warmBest = warm[1];
    const wornBest = worn[2];
    expect(coldFirst).toBeDefined();
    expect(coldBest).toBeDefined();
    expect(warmFirst).toBeDefined();
    expect(warmBest).toBeDefined();
    expect(wornBest).toBeDefined();
    if (!coldFirst || !coldBest || !warmFirst || !warmBest || !wornBest) {
      throw new Error("missing stint report");
    }

    // A cold tire is slower on lap 1 and warms up over the first laps.
    expect(coldFirst.lapTimeSeconds).toBeGreaterThan(
      coldBest.lapTimeSeconds + 1,
    );
    expect(coldFirst.coreTempC).toBeLessThan(coldBest.coreTempC);
    // A pre-warmed tire is faster immediately; the first lap still carries
    // some warm-up and pressure growth.
    expect(warmFirst.lapTimeSeconds).toBeGreaterThan(
      warmBest.lapTimeSeconds,
    );
    // Fifty percent wear costs more than a second per lap at this load.
    expect(wornBest.lapTimeSeconds).toBeGreaterThan(
      warmBest.lapTimeSeconds + 1,
    );
    expect(wornBest.wear01).toBeGreaterThan(0.5);
  }, 120_000);
});
