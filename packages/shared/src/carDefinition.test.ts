import { describe, expect, it } from "vitest";

import {
  CAR_SCHEMA_VERSION,
  PROTOTYPE_CAR_DEFINITION,
  validateCarDefinition,
  type CarDefinition,
} from "./carDefinition";
import { TIRE_COMPOUNDS } from "./tireCompounds";

type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [P in keyof T]: Mutable<T[P]> }
    : T;

function mutableCar(): Mutable<CarDefinition> {
  return JSON.parse(
    JSON.stringify(PROTOTYPE_CAR_DEFINITION),
  ) as Mutable<CarDefinition>;
}

describe("car definition validation", () => {
  it("accepts the shipped prototype and keeps one tire grip source", () => {
    expect(PROTOTYPE_CAR_DEFINITION.schemaVersion).toBe(CAR_SCHEMA_VERSION);
    expect(PROTOTYPE_CAR_DEFINITION.wheels).toHaveLength(4);
    expect(PROTOTYPE_CAR_DEFINITION.drivetrain.gearbox.gearRatios.length).toBe(
      6,
    );
    expect(
      TIRE_COMPOUNDS[PROTOTYPE_CAR_DEFINITION.tireSet.defaultCompound].pacejka
        .longitudinal.d,
    ).toBeGreaterThan(0);
    expect(
      "mu" in
        TIRE_COMPOUNDS[PROTOTYPE_CAR_DEFINITION.tireSet.defaultCompound]
          .pacejka.longitudinal,
    ).toBe(false);
  });

  it("rejects car schema v1 instead of silently reinterpreting it", () => {
    const oldCar: Record<string, unknown> = {
      ...mutableCar(),
      schemaVersion: 1,
    };
    expect(() => validateCarDefinition(oldCar)).toThrow(
      /expected 2, got 1.*not migrated silently/i,
    );
  });

  it("rejects a compound that is not in the car's allowed set", () => {
    const car = mutableCar();
    car.tireSet.allowedCompounds = ["street"];
    car.tireSet.defaultCompound = "sport";
    expect(() => validateCarDefinition(car)).toThrow(
      /defaultCompound.*allowedCompounds/i,
    );
  });

  it("rejects an unsupported schema version", () => {
    const car: Record<string, unknown> = {
      ...mutableCar(),
      schemaVersion: 3,
    };
    expect(() => validateCarDefinition(car)).toThrow(/schemaVersion/);
  });

  it("rejects wheels that disagree with the drivetrain layout", () => {
    const car = mutableCar();
    car.wheels[3].driven = false;
    expect(() => validateCarDefinition(car)).toThrow(/driven/);
  });

  it("rejects an empty or malformed gearbox", () => {
    const car = mutableCar();
    car.drivetrain.gearbox.gearRatios = [];
    expect(() => validateCarDefinition(car)).toThrow(/gearRatios/);
  });

  it("rejects a non-monotonic engine torque curve", () => {
    const car = mutableCar();
    car.drivetrain.engine.torqueCurve[1].rpm =
      car.drivetrain.engine.torqueCurve[0].rpm;
    expect(() => validateCarDefinition(car)).toThrow(/monotonic/);
  });

  it("rejects suspension geometry that cannot compress", () => {
    const car = mutableCar();
    car.suspension.maxCompressionM = car.suspension.restLengthM;
    expect(() => validateCarDefinition(car)).toThrow(/maxCompressionM/);
  });
});
