import { PROTOTYPE_CAR_DEFINITION } from "@auto-life/shared";
import { describe, expect, it } from "vitest";

import {
  brakeTorquePerWheelNm,
  driveTorquePerDrivenWheelNm,
  engineRpmFromWheelSpeed,
  gearRatioFor,
  sampleEngineTorqueNm,
  wheelAngularSpeedFromEngineRpm,
} from "./Drivetrain";

const CAR = PROTOTYPE_CAR_DEFINITION;
const ENGINE = CAR.drivetrain.engine;
const GEARBOX = CAR.drivetrain.gearbox;
const BRAKES = CAR.drivetrain.brakes;

describe("drivetrain", () => {
  it("interpolates the engine torque curve and clamps outside it", () => {
    expect(sampleEngineTorqueNm(ENGINE, 0)).toBe(
      ENGINE.torqueCurve[0]?.torqueNm,
    );
    expect(sampleEngineTorqueNm(ENGINE, 1_000)).toBeGreaterThan(
      sampleEngineTorqueNm(ENGINE, 800),
    );
    expect(sampleEngineTorqueNm(ENGINE, 20_000)).toBe(
      ENGINE.torqueCurve[ENGINE.torqueCurve.length - 1]?.torqueNm,
    );
  });

  it("converts wheel speed to rpm both ways", () => {
    const rpm = 4_000;
    const omega = wheelAngularSpeedFromEngineRpm(rpm, GEARBOX, 3);
    expect(engineRpmFromWheelSpeed(omega, GEARBOX, 3)).toBeCloseTo(
      rpm,
      6,
    );
    expect(gearRatioFor(GEARBOX, 0)).toBe(0);
    expect(gearRatioFor(GEARBOX, 99)).toBe(0);
    expect(gearRatioFor(GEARBOX, -1)).toBe(-GEARBOX.reverseRatio);
  });

  it("splits an open differential equally and cuts torque at the limiter", () => {
    const total = driveTorquePerDrivenWheelNm(
      ENGINE,
      GEARBOX,
      2,
      3_000,
      1,
      2,
    ) * 2;
    const engineTorque = sampleEngineTorqueNm(ENGINE, 3_000);
    expect(total).toBeCloseTo(
      engineTorque *
        (GEARBOX.gearRatios[1] ?? 0) *
        GEARBOX.finalDrive *
        GEARBOX.efficiency,
      6,
    );
    expect(
      driveTorquePerDrivenWheelNm(
        ENGINE,
        GEARBOX,
        1,
        ENGINE.redlineRpm,
        1,
        2,
      ),
    ).toBe(0);
    expect(
      driveTorquePerDrivenWheelNm(
        ENGINE,
        GEARBOX,
        -1,
        2_000,
        1,
        2,
      ),
    ).toBeLessThan(0);
  });

  it("applies brake bias and adds the rear handbrake", () => {
    const front = brakeTorquePerWheelNm(BRAKES, 1, false, "front");
    const rear = brakeTorquePerWheelNm(BRAKES, 1, false, "rear");
    expect(front + rear).toBeCloseTo(
      BRAKES.maxTorqueNm / 2,
      6,
    );
    expect(
      brakeTorquePerWheelNm(BRAKES, 1, true, "rear"),
    ).toBeGreaterThan(rear);
    expect(brakeTorquePerWheelNm(BRAKES, -1, false, "front")).toBe(0);
  });
});
