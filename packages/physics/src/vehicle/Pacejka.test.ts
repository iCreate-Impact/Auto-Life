import { PROTOTYPE_CAR_DEFINITION } from "@auto-life/shared";
import { describe, expect, it } from "vitest";

import {
  computeTireForces,
  magicFormula,
  relaxSlip,
} from "./Pacejka";

const TIRE = PROTOTYPE_CAR_DEFINITION.tire.pacejka;

describe("Pacejka magic formula", () => {
  it("produces zero force at zero slip and the expected peak sign", () => {
    expect(magicFormula(0, TIRE.longitudinal)).toBe(0);
    expect(magicFormula(0.1, TIRE.longitudinal)).toBeGreaterThan(0);
    expect(magicFormula(-0.1, TIRE.longitudinal)).toBeLessThan(0);
  });

  it("stays inside the friction ellipse under combined slip", () => {
    const result = computeTireForces({
      normalLoadN: 4_000,
      slipRatio: 0.4,
      slipAngleRad: 0.25,
      longitudinal: TIRE.longitudinal,
      lateral: TIRE.lateral,
    });

    expect(result.frictionUsage).toBeLessThanOrEqual(1);
    expect(Math.abs(result.longitudinalForceN)).toBeLessThanOrEqual(
      4_000 * TIRE.longitudinal.d + 1e-6,
    );
    expect(Math.abs(result.lateralForceN)).toBeLessThanOrEqual(
      4_000 * TIRE.lateral.d + 1e-6,
    );
  });

  it("relaxes slip over travelled distance without overshoot", () => {
    expect(relaxSlip(0, 1, 0, 0.35)).toBe(0);
    const halfway = relaxSlip(0, 1, 0.175, 0.35);
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(1);
    expect(relaxSlip(0, 1, 10, 0.35)).toBe(1);
  });
});
