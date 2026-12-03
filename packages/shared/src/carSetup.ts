/**
 * Versioned, serializable car setup.
 *
 * Every numeric field is in SI or a named unit. The setup is validated against
 * the per-car limits in CarDefinition before it reaches the simulation.
 * `hashCarSetup` is a stable identity for ghosts, telemetry and leaderboards;
 * it is not an integrity or anti-cheat mechanism.
 */

import type { CarDefinition, TireCompound } from "./carDefinition";
import { TIRE_COMPOUND_IDS } from "./tireCompounds";

export const CAR_SETUP_VERSION = 1;

export interface SetupRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export interface AxlePair {
  readonly front: number;
  readonly rear: number;
}

export interface AxleRange {
  readonly front: SetupRange;
  readonly rear: SetupRange;
}

export interface CarSetupValues {
  readonly tire: {
    readonly compound: TireCompound;
    readonly pressureKPa: AxlePair;
    readonly camberDeg: AxlePair;
    readonly toeDeg: AxlePair;
  };
  readonly suspension: {
    readonly springRateNPerM: AxlePair;
    readonly damperCompressionNsPerM: AxlePair;
    readonly damperReboundNsPerM: AxlePair;
    readonly antiRollBarNPerM: AxlePair;
    readonly rideHeightM: AxlePair;
  };
  readonly brakes: {
    readonly biasFront: number;
  };
  readonly drivetrain: {
    readonly differentialPreloadNm: number;
    readonly differentialPowerRampDeg: number;
    readonly differentialCoastRampDeg: number;
    readonly finalDrive: number;
    readonly gearRatios: readonly number[];
  };
  readonly aero: {
    readonly frontDownforceSetting: number;
    readonly rearDownforceSetting: number;
  };
}

export interface GearRatioLimits {
  readonly minCount: number;
  readonly maxCount: number;
  readonly min: number;
  readonly max: number;
}

export interface CarSetupLimits {
  readonly tire: {
    readonly pressureKPa: AxleRange;
    readonly camberDeg: AxleRange;
    readonly toeDeg: AxleRange;
  };
  readonly suspension: {
    readonly springRateNPerM: AxleRange;
    readonly damperCompressionNsPerM: AxleRange;
    readonly damperReboundNsPerM: AxleRange;
    readonly antiRollBarNPerM: AxleRange;
    readonly rideHeightM: AxleRange;
  };
  readonly brakes: {
    readonly biasFront: SetupRange;
  };
  readonly drivetrain: {
    readonly differentialPreloadNm: SetupRange;
    readonly differentialPowerRampDeg: SetupRange;
    readonly differentialCoastRampDeg: SetupRange;
    readonly finalDrive: SetupRange;
    readonly gearRatios: GearRatioLimits;
  };
  readonly aero: {
    readonly frontDownforceSetting: SetupRange;
    readonly rearDownforceSetting: SetupRange;
  };
}

export interface CarSetup extends CarSetupValues {
  readonly schemaVersion: 1;
  readonly carId: string;
}

/**
 * Validates values without a car reference. Car-specific checks live in
 * validateCarSetup.
 */
export function validateCarSetupValues(
  input: unknown,
  path = "carSetup",
): CarSetupValues {
  const root = asObject(input, path);
  const tire = asObject(root.tire, `${path}.tire`);
  const suspension = asObject(root.suspension, `${path}.suspension`);
  const brakes = asObject(root.brakes, `${path}.brakes`);
  const drivetrain = asObject(root.drivetrain, `${path}.drivetrain`);
  const aero = asObject(root.aero, `${path}.aero`);

  return {
    tire: {
      compound: readEnum(
        tire,
        "compound",
        TIRE_COMPOUND_IDS,
        `${path}.tire.compound`,
      ),
      pressureKPa: readAxlePair(
        tire,
        "pressureKPa",
        `${path}.tire.pressureKPa`,
        50,
        500,
      ),
      camberDeg: readAxlePair(
        tire,
        "camberDeg",
        `${path}.tire.camberDeg`,
        -10,
        10,
      ),
      toeDeg: readAxlePair(
        tire,
        "toeDeg",
        `${path}.tire.toeDeg`,
        -2,
        2,
      ),
    },
    suspension: {
      springRateNPerM: readAxlePair(
        suspension,
        "springRateNPerM",
        `${path}.suspension.springRateNPerM`,
        1,
        500_000,
      ),
      damperCompressionNsPerM: readAxlePair(
        suspension,
        "damperCompressionNsPerM",
        `${path}.suspension.damperCompressionNsPerM`,
        0,
        100_000,
      ),
      damperReboundNsPerM: readAxlePair(
        suspension,
        "damperReboundNsPerM",
        `${path}.suspension.damperReboundNsPerM`,
        0,
        100_000,
      ),
      antiRollBarNPerM: readAxlePair(
        suspension,
        "antiRollBarNPerM",
        `${path}.suspension.antiRollBarNPerM`,
        0,
        200_000,
      ),
      rideHeightM: readAxlePair(
        suspension,
        "rideHeightM",
        `${path}.suspension.rideHeightM`,
        -0.15,
        0.15,
      ),
    },
    brakes: {
      biasFront: readNumber(
        brakes,
        "biasFront",
        `${path}.brakes.biasFront`,
        0,
        1,
      ),
    },
    drivetrain: {
      differentialPreloadNm: readNumber(
        drivetrain,
        "differentialPreloadNm",
        `${path}.drivetrain.differentialPreloadNm`,
        0,
        5_000,
      ),
      differentialPowerRampDeg: readNumber(
        drivetrain,
        "differentialPowerRampDeg",
        `${path}.drivetrain.differentialPowerRampDeg`,
        0,
        90,
      ),
      differentialCoastRampDeg: readNumber(
        drivetrain,
        "differentialCoastRampDeg",
        `${path}.drivetrain.differentialCoastRampDeg`,
        0,
        90,
      ),
      finalDrive: readNumber(
        drivetrain,
        "finalDrive",
        `${path}.drivetrain.finalDrive`,
        0.5,
        10,
      ),
      gearRatios: readNumberArray(
        drivetrain.gearRatios,
        `${path}.drivetrain.gearRatios`,
        0.05,
        10,
        1,
        8,
      ),
    },
    aero: {
      frontDownforceSetting: readNumber(
        aero,
        "frontDownforceSetting",
        `${path}.aero.frontDownforceSetting`,
        0,
        1,
      ),
      rearDownforceSetting: readNumber(
        aero,
        "rearDownforceSetting",
        `${path}.aero.rearDownforceSetting`,
        0,
        1,
      ),
    },
  };
}

export function validateCarSetupLimits(
  input: unknown,
  path = "carSetupLimits",
): CarSetupLimits {
  const root = asObject(input, path);
  const tire = asObject(root.tire, `${path}.tire`);
  const suspension = asObject(root.suspension, `${path}.suspension`);
  const brakes = asObject(root.brakes, `${path}.brakes`);
  const drivetrain = asObject(root.drivetrain, `${path}.drivetrain`);
  const aero = asObject(root.aero, `${path}.aero`);
  const gearRatios = asObject(
    drivetrain.gearRatios,
    `${path}.drivetrain.gearRatios`,
  );

  const limits: CarSetupLimits = {
    tire: {
      pressureKPa: readAxleRange(
        tire,
        "pressureKPa",
        `${path}.tire.pressureKPa`,
      ),
      camberDeg: readAxleRange(
        tire,
        "camberDeg",
        `${path}.tire.camberDeg`,
      ),
      toeDeg: readAxleRange(tire, "toeDeg", `${path}.tire.toeDeg`),
    },
    suspension: {
      springRateNPerM: readAxleRange(
        suspension,
        "springRateNPerM",
        `${path}.suspension.springRateNPerM`,
      ),
      damperCompressionNsPerM: readAxleRange(
        suspension,
        "damperCompressionNsPerM",
        `${path}.suspension.damperCompressionNsPerM`,
      ),
      damperReboundNsPerM: readAxleRange(
        suspension,
        "damperReboundNsPerM",
        `${path}.suspension.damperReboundNsPerM`,
      ),
      antiRollBarNPerM: readAxleRange(
        suspension,
        "antiRollBarNPerM",
        `${path}.suspension.antiRollBarNPerM`,
      ),
      rideHeightM: readAxleRange(
        suspension,
        "rideHeightM",
        `${path}.suspension.rideHeightM`,
      ),
    },
    brakes: {
      biasFront: readSetupRange(
        brakes,
        "biasFront",
        `${path}.brakes.biasFront`,
      ),
    },
    drivetrain: {
      differentialPreloadNm: readSetupRange(
        drivetrain,
        "differentialPreloadNm",
        `${path}.drivetrain.differentialPreloadNm`,
      ),
      differentialPowerRampDeg: readSetupRange(
        drivetrain,
        "differentialPowerRampDeg",
        `${path}.drivetrain.differentialPowerRampDeg`,
      ),
      differentialCoastRampDeg: readSetupRange(
        drivetrain,
        "differentialCoastRampDeg",
        `${path}.drivetrain.differentialCoastRampDeg`,
      ),
      finalDrive: readSetupRange(
        drivetrain,
        "finalDrive",
        `${path}.drivetrain.finalDrive`,
      ),
      gearRatios: {
        minCount: readInteger(
          gearRatios,
          "minCount",
          `${path}.drivetrain.gearRatios.minCount`,
          1,
          8,
        ),
        maxCount: readInteger(
          gearRatios,
          "maxCount",
          `${path}.drivetrain.gearRatios.maxCount`,
          1,
          8,
        ),
        min: readNumber(
          gearRatios,
          "min",
          `${path}.drivetrain.gearRatios.min`,
          0.05,
        ),
        max: readNumber(
          gearRatios,
          "max",
          `${path}.drivetrain.gearRatios.max`,
          0.05,
        ),
      },
    },
    aero: {
      frontDownforceSetting: readSetupRange(
        aero,
        "frontDownforceSetting",
        `${path}.aero.frontDownforceSetting`,
      ),
      rearDownforceSetting: readSetupRange(
        aero,
        "rearDownforceSetting",
        `${path}.aero.rearDownforceSetting`,
      ),
    },
  };

  validateLimits(limits, path);
  return limits;
}

export function validateCarSetup(
  car: CarDefinition,
  input: unknown,
): CarSetup {
  const root = asObject(input, "carSetup");
  const schemaVersion = readInteger(
    root,
    "schemaVersion",
    "carSetup.schemaVersion",
  );
  if (schemaVersion !== CAR_SETUP_VERSION) {
    throw new Error(
      `carSetup.schemaVersion: expected ${CAR_SETUP_VERSION}, got ${schemaVersion}.`,
    );
  }
  const carId = readString(root, "carId", "carSetup.carId");
  if (carId !== car.id) {
    throw new Error(
      `carSetup.carId: expected ${car.id}, got ${carId}.`,
    );
  }

  const values = validateCarSetupValues(root, "carSetup");
  if (!car.tireSet.allowedCompounds.includes(values.tire.compound)) {
    throw new Error(
      `carSetup.tire.compound: ${values.tire.compound} is not allowed on ${car.id}.`,
    );
  }

  const limits = car.setup.limits;
  checkAxleRange(
    values.tire.pressureKPa,
    limits.tire.pressureKPa,
    "carSetup.tire.pressureKPa",
  );
  checkAxleRange(
    values.tire.pressureKPa,
    {
      front: car.tireSet.pressureRangeKPa.front,
      rear: car.tireSet.pressureRangeKPa.rear,
    },
    "carSetup.tire.pressureKPa",
  );
  checkAxleRange(
    values.tire.camberDeg,
    limits.tire.camberDeg,
    "carSetup.tire.camberDeg",
  );
  checkAxleRange(
    values.tire.toeDeg,
    limits.tire.toeDeg,
    "carSetup.tire.toeDeg",
  );
  checkAxleRange(
    values.suspension.springRateNPerM,
    limits.suspension.springRateNPerM,
    "carSetup.suspension.springRateNPerM",
  );
  checkAxleRange(
    values.suspension.damperCompressionNsPerM,
    limits.suspension.damperCompressionNsPerM,
    "carSetup.suspension.damperCompressionNsPerM",
  );
  checkAxleRange(
    values.suspension.damperReboundNsPerM,
    limits.suspension.damperReboundNsPerM,
    "carSetup.suspension.damperReboundNsPerM",
  );
  checkAxleRange(
    values.suspension.antiRollBarNPerM,
    limits.suspension.antiRollBarNPerM,
    "carSetup.suspension.antiRollBarNPerM",
  );
  checkAxleRange(
    values.suspension.rideHeightM,
    limits.suspension.rideHeightM,
    "carSetup.suspension.rideHeightM",
  );
  checkRange(
    values.brakes.biasFront,
    limits.brakes.biasFront,
    "carSetup.brakes.biasFront",
  );
  checkRange(
    values.drivetrain.differentialPreloadNm,
    limits.drivetrain.differentialPreloadNm,
    "carSetup.drivetrain.differentialPreloadNm",
  );
  checkRange(
    values.drivetrain.differentialPowerRampDeg,
    limits.drivetrain.differentialPowerRampDeg,
    "carSetup.drivetrain.differentialPowerRampDeg",
  );
  checkRange(
    values.drivetrain.differentialCoastRampDeg,
    limits.drivetrain.differentialCoastRampDeg,
    "carSetup.drivetrain.differentialCoastRampDeg",
  );
  checkRange(
    values.drivetrain.finalDrive,
    limits.drivetrain.finalDrive,
    "carSetup.drivetrain.finalDrive",
  );
  checkGearRatios(values.drivetrain.gearRatios, limits.drivetrain.gearRatios);
  checkRange(
    values.aero.frontDownforceSetting,
    limits.aero.frontDownforceSetting,
    "carSetup.aero.frontDownforceSetting",
  );
  checkRange(
    values.aero.rearDownforceSetting,
    limits.aero.rearDownforceSetting,
    "carSetup.aero.rearDownforceSetting",
  );

  return {
    schemaVersion: CAR_SETUP_VERSION,
    carId,
    ...values,
  };
}

export function createDefaultSetup(car: CarDefinition): CarSetup {
  const defaults = car.setup.defaults;
  return {
    schemaVersion: CAR_SETUP_VERSION,
    carId: car.id,
    tire: {
      ...defaults.tire,
      pressureKPa: { ...defaults.tire.pressureKPa },
      camberDeg: { ...defaults.tire.camberDeg },
      toeDeg: { ...defaults.tire.toeDeg },
    },
    suspension: {
      ...defaults.suspension,
      springRateNPerM: { ...defaults.suspension.springRateNPerM },
      damperCompressionNsPerM: {
        ...defaults.suspension.damperCompressionNsPerM,
      },
      damperReboundNsPerM: {
        ...defaults.suspension.damperReboundNsPerM,
      },
      antiRollBarNPerM: { ...defaults.suspension.antiRollBarNPerM },
      rideHeightM: { ...defaults.suspension.rideHeightM },
    },
    brakes: { ...defaults.brakes },
    drivetrain: {
      ...defaults.drivetrain,
      gearRatios: [...defaults.drivetrain.gearRatios],
    },
    aero: { ...defaults.aero },
  };
}

/** Stable FNV-1a 64-bit hash of the validated setup, independent of key order. */
export function hashCarSetup(setup: CarSetup): string {
  const json = stableStringify(setup);
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < json.length; index += 1) {
    hash ^= BigInt(json.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function validateLimits(limits: CarSetupLimits, path: string): void {
  validateAxleRange(
    limits.tire.pressureKPa,
    `${path}.tire.pressureKPa`,
  );
  validateAxleRange(
    limits.tire.camberDeg,
    `${path}.tire.camberDeg`,
  );
  validateAxleRange(limits.tire.toeDeg, `${path}.tire.toeDeg`);
  validateAxleRange(
    limits.suspension.springRateNPerM,
    `${path}.suspension.springRateNPerM`,
  );
  validateAxleRange(
    limits.suspension.damperCompressionNsPerM,
    `${path}.suspension.damperCompressionNsPerM`,
  );
  validateAxleRange(
    limits.suspension.damperReboundNsPerM,
    `${path}.suspension.damperReboundNsPerM`,
  );
  validateAxleRange(
    limits.suspension.antiRollBarNPerM,
    `${path}.suspension.antiRollBarNPerM`,
  );
  validateAxleRange(
    limits.suspension.rideHeightM,
    `${path}.suspension.rideHeightM`,
  );
  validateSetupRange(limits.brakes.biasFront, `${path}.brakes.biasFront`);
  validateSetupRange(
    limits.aero.frontDownforceSetting,
    `${path}.aero.frontDownforceSetting`,
  );
  validateSetupRange(
    limits.aero.rearDownforceSetting,
    `${path}.aero.rearDownforceSetting`,
  );

  const drivetrain = limits.drivetrain;
  validateSetupRange(
    drivetrain.differentialPreloadNm,
    `${path}.drivetrain.differentialPreloadNm`,
  );
  validateSetupRange(
    drivetrain.differentialPowerRampDeg,
    `${path}.drivetrain.differentialPowerRampDeg`,
  );
  validateSetupRange(
    drivetrain.differentialCoastRampDeg,
    `${path}.drivetrain.differentialCoastRampDeg`,
  );
  validateSetupRange(
    drivetrain.finalDrive,
    `${path}.drivetrain.finalDrive`,
  );
  if (drivetrain.gearRatios.minCount > drivetrain.gearRatios.maxCount) {
    throw new Error(
      `${path}.drivetrain.gearRatios.minCount: cannot exceed maxCount.`,
    );
  }
  if (drivetrain.gearRatios.min > drivetrain.gearRatios.max) {
    throw new Error(
      `${path}.drivetrain.gearRatios.min: cannot exceed max.`,
    );
  }
}

function validateAxleRange(range: AxleRange, path: string): void {
  validateSetupRange(range.front, `${path}.front`);
  validateSetupRange(range.rear, `${path}.rear`);
}

function validateSetupRange(range: SetupRange, path: string): void {
  if (
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    !Number.isFinite(range.step) ||
    range.min >= range.max ||
    range.step <= 0
  ) {
    throw new Error(`${path}: expected min < max and step > 0.`);
  }
}

function checkAxleRange(
  values: AxlePair,
  limits: AxleRange,
  path: string,
): void {
  checkRange(values.front, limits.front, `${path}.front`);
  checkRange(values.rear, limits.rear, `${path}.rear`);
}

function checkRange(value: number, range: SetupRange, path: string): void {
  if (
    !Number.isFinite(value) ||
    value < range.min ||
    value > range.max
  ) {
    throw new Error(
      `${path}: expected a value from ${range.min} to ${range.max}.`,
    );
  }
}

function checkGearRatios(
  values: readonly number[],
  limits: GearRatioLimits,
): void {
  if (values.length < limits.minCount || values.length > limits.maxCount) {
    throw new Error(
      `carSetup.drivetrain.gearRatios: expected ${limits.minCount} to ${limits.maxCount} ratios.`,
    );
  }
  for (const [index, value] of values.entries()) {
    if (!Number.isFinite(value) || value < limits.min || value > limits.max) {
      throw new Error(
        `carSetup.drivetrain.gearRatios[${index}]: expected ${limits.min} to ${limits.max}.`,
      );
    }
  }
}

function readAxlePair(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max: number,
): AxlePair {
  const value = asObject(input[key], path);
  return {
    front: readNumber(value, "front", `${path}.front`, min, max),
    rear: readNumber(value, "rear", `${path}.rear`, min, max),
  };
}

function readAxleRange(
  input: Record<string, unknown>,
  key: string,
  path: string,
): AxleRange {
  const value = asObject(input[key], path);
  return {
    front: readSetupRange(value, "front", `${path}.front`),
    rear: readSetupRange(value, "rear", `${path}.rear`),
  };
}

function readSetupRange(
  input: Record<string, unknown>,
  key: string,
  path: string,
): SetupRange {
  const value = asObject(input[key], path);
  return {
    min: readNumber(value, "min", `${path}.min`, -Infinity),
    max: readNumber(value, "max", `${path}.max`, -Infinity),
    step: readNumber(value, "step", `${path}.step`, 0),
  };
}

function readNumberArray(
  value: unknown,
  path: string,
  min: number,
  max: number,
  minLength: number,
  maxLength: number,
): number[] {
  if (!Array.isArray(value)) {
    throw new Error(`${path}: expected an array.`);
  }
  if (value.length < minLength || value.length > maxLength) {
    throw new Error(
      `${path}: expected ${minLength} to ${maxLength} values.`,
    );
  }
  return value.map((entry, index) =>
    readFiniteNumber(entry, `${path}[${index}]`, min, max),
  );
}

function asObject(
  input: unknown,
  path: string,
): Record<string, unknown> {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new Error(`${path}: expected an object.`);
  }
  return input as Record<string, unknown>;
}

function readString(
  input: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${path}: expected a non-empty string.`);
  }
  return value;
}

function readNumber(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max = Infinity,
): number {
  return readFiniteNumber(input[key], path, min, max);
}

function readInteger(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  const value = readNumber(input, key, path, min, max);
  if (!Number.isInteger(value)) {
    throw new Error(`${path}: expected an integer.`);
  }
  return value;
}

function readFiniteNumber(
  value: unknown,
  path: string,
  min: number,
  max = Infinity,
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${path}: expected a finite number from ${min} to ${max}.`);
  }
  return value;
}

function readEnum<const T extends readonly string[]>(
  input: Record<string, unknown>,
  key: string,
  allowed: T,
  path: string,
): T[number] {
  const value = input[key];
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new Error(`${path}: expected one of ${allowed.join(", ")}.`);
  }
  return value as T[number];
}
