import { describe, expect, it } from "vitest";

import {
  CAR_SETUP_VERSION,
  createDefaultSetup,
  hashCarSetup,
  validateCarSetup,
} from "./carSetup";
import { PROTOTYPE_CAR_DEFINITION } from "./carDefinition";

describe("car setup", () => {
  it("creates a valid setup from the car defaults", () => {
    const setup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
    expect(setup.schemaVersion).toBe(CAR_SETUP_VERSION);
    expect(setup.carId).toBe(PROTOTYPE_CAR_DEFINITION.id);
    expect(validateCarSetup(PROTOTYPE_CAR_DEFINITION, setup).carId).toBe(
      setup.carId,
    );
  });

  it("has a stable setup hash independent of key order", () => {
    const setup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
    const reordered = {
      aero: setup.aero,
      drivetrain: setup.drivetrain,
      brakes: setup.brakes,
      suspension: setup.suspension,
      tire: setup.tire,
      carId: setup.carId,
      schemaVersion: setup.schemaVersion,
    };
    expect(hashCarSetup(setup)).toBe(hashCarSetup(reordered));
    expect(hashCarSetup(setup)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("rejects values outside the car limits", () => {
    const setup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
    const broken = {
      ...setup,
      brakes: { ...setup.brakes, biasFront: 0.95 },
    };
    expect(() => validateCarSetup(PROTOTYPE_CAR_DEFINITION, broken)).toThrow(
      /brakes\.biasFront/,
    );
  });

  it("rejects a compound the car does not allow", () => {
    const setup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
    const broken = {
      ...setup,
      tire: { ...setup.tire, compound: "slick" as const },
    };
    const car = {
      ...PROTOTYPE_CAR_DEFINITION,
      tireSet: {
        ...PROTOTYPE_CAR_DEFINITION.tireSet,
        allowedCompounds: ["street", "sport"] as const,
      },
    };
    expect(() => validateCarSetup(car, broken)).toThrow(
      /not allowed/,
    );
  });
});
