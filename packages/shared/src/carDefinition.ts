/**
 * Versioned, runtime-validated car definition.
 *
 * SI units. Right-handed axes: +X left, +Y up, +Z forward, matching Three.js
 * and Rapier. Steering input is driver-relative, so +1 right rotates the front
 * wheels negatively about +Y.
 *
 * Tire grip lives in the central TIRE_COMPOUNDS table. A car selects allowed
 * compounds and may apply a per-axle `gripScale` multiplier to that compound.
 * That multiplier is not a second mu and must not be used as one.
 */

import prototypeCarJson from "./cars/prototypeCar.json";
import {
  validateCarSetup,
  validateCarSetupLimits,
  validateCarSetupValues,
  type CarSetupLimits,
  type CarSetupValues,
  type SetupRange,
} from "./carSetup";
import type { GearboxMode } from "./input";
import { TIRE_COMPOUND_IDS } from "./tireCompounds";

export const CAR_SCHEMA_VERSION = 2;
export const CAR_WHEEL_IDS = [
  "frontLeft",
  "frontRight",
  "rearLeft",
  "rearRight",
] as const;

export type CarWheelId = (typeof CAR_WHEEL_IDS)[number];
export type DrivetrainLayout = "fwd" | "rwd" | "awd";
export type TireCompound = (typeof TIRE_COMPOUND_IDS)[number];
export type DefaultGearboxMode = GearboxMode;

export type Vec3 = readonly [number, number, number];

export interface ChassisDefinition {
  readonly massKg: number;
  readonly centerOfMassM: Vec3;
  readonly inertiaKgM2: Vec3;
  readonly halfExtentsM: Vec3;
  readonly colliderCenterM: Vec3;
  readonly linearDamping: number;
  readonly angularDamping: number;
  readonly friction: number;
  readonly restitution: number;
}

export interface SuspensionDefinition {
  readonly restLengthM: number;
  readonly maxCompressionM: number;
  readonly springRateNPerM: number;
  readonly bumpStopTravelM: number;
  readonly bumpStopRateNPerM: number;
  readonly damperCompressionNsPerM: number;
  readonly damperReboundNsPerM: number;
}

export interface WheelDefinition {
  readonly id: CarWheelId;
  readonly hardpointM: Vec3;
  readonly radiusM: number;
  readonly widthM: number;
  readonly inertiaKgM2: number;
  readonly steerable: boolean;
  readonly driven: boolean;
}

export interface PacejkaCoefficients {
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
}

export interface TireSetDefinition {
  readonly allowedCompounds: readonly TireCompound[];
  readonly defaultCompound: TireCompound;
  readonly pressureRangeKPa: {
    readonly front: SetupRange;
    readonly rear: SetupRange;
  };
  /**
   * Optional per-axle multiplier on the selected compound's force. 1.0 is the
   * compound's authored force. This is not a second mu.
   */
  readonly gripScale?: {
    readonly front?: number;
    readonly rear?: number;
  };
}

export interface AeroDefinition {
  readonly dragCoefficient: number;
  readonly frontalAreaM2: number;
  readonly frontDownforceCoefficient: number;
  readonly rearDownforceCoefficient: number;
  readonly groundEffect: {
    readonly minRideHeightM: number;
    readonly maxRideHeightM: number;
    readonly frontGain: number;
    readonly rearGain: number;
  };
}

export interface EngineTorquePoint {
  readonly rpm: number;
  readonly torqueNm: number;
}

export interface EngineDefinition {
  readonly idleRpm: number;
  readonly redlineRpm: number;
  readonly torqueCurve: readonly EngineTorquePoint[];
}

export interface TurboDefinition {
  readonly maxBoostBar: number;
  readonly spoolRpm: number;
  readonly spoolTimeSeconds: number;
  readonly torqueMultiplier: number;
}

export interface GearboxDefinition {
  readonly gearRatios: readonly number[];
  readonly reverseRatio: number;
  readonly finalDrive: number;
  readonly efficiency: number;
  readonly shiftTimeSeconds: number;
}

export interface SteeringDefinition {
  readonly maxAngleDeg: number;
}

export interface BrakeDefinition {
  readonly maxTorqueNm: number;
  readonly biasFront: number;
  readonly handbrakeTorqueNm: number;
}

export type DifferentialDefinition =
  | { readonly type: "open" }
  | {
      readonly type: "lsd";
      readonly preloadNm: number;
      readonly powerRampDeg: number;
      readonly coastRampDeg: number;
    };

export interface DrivetrainDefinition {
  readonly layout: DrivetrainLayout;
  readonly engine: EngineDefinition;
  readonly turbo?: TurboDefinition;
  readonly gearbox: GearboxDefinition;
  readonly brakes: BrakeDefinition;
  readonly differential: DifferentialDefinition;
}

export interface CarSetupDefinition {
  readonly defaults: CarSetupValues;
  readonly limits: CarSetupLimits;
}

export interface CarDefinition {
  readonly schemaVersion: 2;
  readonly id: string;
  readonly name: string;
  readonly classId: string;
  readonly chassis: ChassisDefinition;
  readonly suspension: SuspensionDefinition;
  readonly steering: SteeringDefinition;
  readonly wheels: readonly WheelDefinition[];
  readonly tireSet: TireSetDefinition;
  readonly aero: AeroDefinition;
  readonly drivetrain: DrivetrainDefinition;
  readonly defaultGearbox: DefaultGearboxMode;
  readonly setup: CarSetupDefinition;
}

export const PROTOTYPE_CAR_DEFINITION: CarDefinition =
  validateCarDefinition(prototypeCarJson);

export function validateCarDefinition(input: unknown): CarDefinition {
  const root = asObject(input, "car");
  const schemaVersion = readInteger(
    root,
    "schemaVersion",
    "car.schemaVersion",
  );
  if (schemaVersion !== CAR_SCHEMA_VERSION) {
    throw new Error(
      `car.schemaVersion: expected ${CAR_SCHEMA_VERSION}, got ${schemaVersion}. ` +
        "Car schema v1 recordings are not migrated silently; re-record them with the current build.",
    );
  }

  const id = readString(root, "id", "car.id");
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error("car.id: use lowercase letters, digits and hyphens.");
  }
  const name = readString(root, "name", "car.name");
  const classId = readString(root, "classId", "car.classId");
  const chassis = validateChassis(asObject(root.chassis, "car.chassis"));
  const suspension = validateSuspension(
    asObject(root.suspension, "car.suspension"),
  );
  const steering = validateSteering(
    asObject(root.steering, "car.steering"),
  );
  const drivetrainInput = asObject(root.drivetrain, "car.drivetrain");
  const layout = readEnum(
    drivetrainInput,
    "layout",
    ["fwd", "rwd", "awd"] as const,
    "car.drivetrain.layout",
  );
  const wheels = validateWheels(root.wheels, layout);
  const tireSet = validateTireSet(
    asObject(root.tireSet, "car.tireSet"),
  );
  const aero = validateAero(asObject(root.aero, "car.aero"));
  const drivetrain = validateDrivetrain(drivetrainInput);
  const defaultGearbox = readEnum(
    root,
    "defaultGearbox",
    ["auto", "manual"] as const,
    "car.defaultGearbox",
  );
  const setupInput = asObject(root.setup, "car.setup");
  const setup: CarSetupDefinition = {
    defaults: validateCarSetupValues(
      setupInput.defaults,
      "car.setup.defaults",
    ),
    limits: validateCarSetupLimits(
      setupInput.limits,
      "car.setup.limits",
    ),
  };

  const car: CarDefinition = {
    schemaVersion: CAR_SCHEMA_VERSION,
    id,
    name,
    classId,
    chassis,
    suspension,
    steering,
    wheels,
    tireSet,
    aero,
    drivetrain,
    defaultGearbox,
    setup,
  };

  // Validate the shipped defaults against the limits and tire set so a bad
  // default cannot reach the simulation.
  validateCarSetup(car, {
    schemaVersion: 1,
    carId: id,
    ...setup.defaults,
  });

  return car;
}

function validateSteering(
  input: Record<string, unknown>,
): SteeringDefinition {
  return {
    maxAngleDeg: readNumber(
      input,
      "maxAngleDeg",
      "car.steering.maxAngleDeg",
      5,
      60,
    ),
  };
}

function validateChassis(input: Record<string, unknown>): ChassisDefinition {
  const halfExtentsM = readVec3(
    input,
    "halfExtentsM",
    "car.chassis.halfExtentsM",
  );
  if (halfExtentsM.some((value) => value <= 0)) {
    throw new Error("car.chassis.halfExtentsM: all values must be positive.");
  }

  const inertiaKgM2 = readVec3(
    input,
    "inertiaKgM2",
    "car.chassis.inertiaKgM2",
  );
  if (inertiaKgM2.some((value) => value <= 0)) {
    throw new Error("car.chassis.inertiaKgM2: all values must be positive.");
  }

  return {
    massKg: readNumber(input, "massKg", "car.chassis.massKg", 200, 4000),
    centerOfMassM: readVec3(
      input,
      "centerOfMassM",
      "car.chassis.centerOfMassM",
    ),
    inertiaKgM2,
    halfExtentsM,
    colliderCenterM: readVec3(
      input,
      "colliderCenterM",
      "car.chassis.colliderCenterM",
    ),
    linearDamping: readNumber(
      input,
      "linearDamping",
      "car.chassis.linearDamping",
      0,
      5,
    ),
    angularDamping: readNumber(
      input,
      "angularDamping",
      "car.chassis.angularDamping",
      0,
      5,
    ),
    friction: readNumber(input, "friction", "car.chassis.friction", 0, 2),
    restitution: readNumber(
      input,
      "restitution",
      "car.chassis.restitution",
      0,
      1,
    ),
  };
}

function validateSuspension(
  input: Record<string, unknown>,
): SuspensionDefinition {
  const restLengthM = readNumber(
    input,
    "restLengthM",
    "car.suspension.restLengthM",
    0.1,
    1,
  );
  const maxCompressionM = readNumber(
    input,
    "maxCompressionM",
    "car.suspension.maxCompressionM",
    0.01,
    0.5,
  );
  if (maxCompressionM >= restLengthM) {
    throw new Error(
      "car.suspension.maxCompressionM: must be smaller than restLengthM.",
    );
  }

  const bumpStopTravelM = readNumber(
    input,
    "bumpStopTravelM",
    "car.suspension.bumpStopTravelM",
    0.01,
    0.5,
  );
  if (bumpStopTravelM >= maxCompressionM) {
    throw new Error(
      "car.suspension.bumpStopTravelM: must be smaller than maxCompressionM.",
    );
  }

  return {
    restLengthM,
    maxCompressionM,
    springRateNPerM: readNumber(
      input,
      "springRateNPerM",
      "car.suspension.springRateNPerM",
      1,
    ),
    bumpStopTravelM,
    bumpStopRateNPerM: readNumber(
      input,
      "bumpStopRateNPerM",
      "car.suspension.bumpStopRateNPerM",
      1,
    ),
    damperCompressionNsPerM: readNumber(
      input,
      "damperCompressionNsPerM",
      "car.suspension.damperCompressionNsPerM",
      1,
    ),
    damperReboundNsPerM: readNumber(
      input,
      "damperReboundNsPerM",
      "car.suspension.damperReboundNsPerM",
      1,
    ),
  };
}

function validateWheels(
  input: unknown,
  layout: DrivetrainLayout,
): WheelDefinition[] {
  const values = asArray(input, "car.wheels");
  if (values.length !== CAR_WHEEL_IDS.length) {
    throw new Error(
      `car.wheels: expected ${CAR_WHEEL_IDS.length} wheels, got ${values.length}.`,
    );
  }

  const wheels = values.map((value, index) => {
    const path = `car.wheels[${index}]`;
    const wheel = asObject(value, path);
    const id = readEnum(wheel, "id", CAR_WHEEL_IDS, `${path}.id`);
    if (id !== CAR_WHEEL_IDS[index]) {
      throw new Error(
        `${path}.id: expected ${CAR_WHEEL_IDS[index]} at index ${index}, got ${id}.`,
      );
    }
    return {
      id,
      hardpointM: readVec3(wheel, "hardpointM", `${path}.hardpointM`),
      radiusM: readNumber(wheel, "radiusM", `${path}.radiusM`, 0.1, 1),
      widthM: readNumber(wheel, "widthM", `${path}.widthM`, 0.05, 0.8),
      inertiaKgM2: readNumber(
        wheel,
        "inertiaKgM2",
        `${path}.inertiaKgM2`,
        0.1,
        20,
      ),
      steerable: readBoolean(wheel, "steerable", `${path}.steerable`),
      driven: readBoolean(wheel, "driven", `${path}.driven`),
    } satisfies WheelDefinition;
  });

  for (const [index, wheel] of wheels.entries()) {
    const shouldSteer = index < 2;
    if (wheel.steerable !== shouldSteer) {
      throw new Error(
        `car.wheels[${index}].steerable: front wheels steer and rear wheels do not in this schema version.`,
      );
    }
    const shouldDrive =
      layout === "awd" || (layout === "fwd" ? index < 2 : index >= 2);
    if (wheel.driven !== shouldDrive) {
      throw new Error(
        `car.wheels[${index}].driven: does not match ${layout} drivetrain layout.`,
      );
    }
  }

  return wheels;
}

function validateTireSet(
  input: Record<string, unknown>,
): TireSetDefinition {
  const allowedRaw = asArray(
    input.allowedCompounds,
    "car.tireSet.allowedCompounds",
  );
  if (allowedRaw.length === 0) {
    throw new Error("car.tireSet.allowedCompounds: need at least one compound.");
  }
  const allowedCompounds = allowedRaw.map((value, index) => {
    if (typeof value !== "string") {
      throw new Error(
        `car.tireSet.allowedCompounds[${index}]: expected a string.`,
      );
    }
    return readEnumValue(
      value,
      TIRE_COMPOUND_IDS,
      `car.tireSet.allowedCompounds[${index}]`,
    );
  });
  if (new Set(allowedCompounds).size !== allowedCompounds.length) {
    throw new Error("car.tireSet.allowedCompounds: duplicate compound.");
  }

  const defaultCompound = readEnum(
    input,
    "defaultCompound",
    TIRE_COMPOUND_IDS,
    "car.tireSet.defaultCompound",
  );
  if (!allowedCompounds.includes(defaultCompound)) {
    throw new Error(
      "car.tireSet.defaultCompound: must be included in allowedCompounds.",
    );
  }

  const pressureInput = asObject(
    input.pressureRangeKPa,
    "car.tireSet.pressureRangeKPa",
  );
  const pressureRangeKPa = {
    front: readSetupRange(
      pressureInput,
      "front",
      "car.tireSet.pressureRangeKPa.front",
    ),
    rear: readSetupRange(
      pressureInput,
      "rear",
      "car.tireSet.pressureRangeKPa.rear",
    ),
  };

  let gripScale: TireSetDefinition["gripScale"];
  if (input.gripScale !== undefined) {
    const gripInput = asObject(input.gripScale, "car.tireSet.gripScale");
    gripScale = {
      front: readOptionalNumber(
        gripInput,
        "front",
        "car.tireSet.gripScale.front",
        0.5,
        1.5,
      ),
      rear: readOptionalNumber(
        gripInput,
        "rear",
        "car.tireSet.gripScale.rear",
        0.5,
        1.5,
      ),
    };
  }

  return {
    allowedCompounds,
    defaultCompound,
    pressureRangeKPa,
    ...(gripScale ? { gripScale } : {}),
  };
}

function validateAero(input: Record<string, unknown>): AeroDefinition {
  const groundEffectInput = asObject(
    input.groundEffect,
    "car.aero.groundEffect",
  );
  const minRideHeightM = readNumber(
    groundEffectInput,
    "minRideHeightM",
    "car.aero.groundEffect.minRideHeightM",
    0,
    0.5,
  );
  const maxRideHeightM = readNumber(
    groundEffectInput,
    "maxRideHeightM",
    "car.aero.groundEffect.maxRideHeightM",
    0,
    0.5,
  );
  if (maxRideHeightM <= minRideHeightM) {
    throw new Error(
      "car.aero.groundEffect.maxRideHeightM: must be greater than minRideHeightM.",
    );
  }

  return {
    dragCoefficient: readNumber(
      input,
      "dragCoefficient",
      "car.aero.dragCoefficient",
      0.05,
      1.5,
    ),
    frontalAreaM2: readNumber(
      input,
      "frontalAreaM2",
      "car.aero.frontalAreaM2",
      0.5,
      5,
    ),
    frontDownforceCoefficient: readNumber(
      input,
      "frontDownforceCoefficient",
      "car.aero.frontDownforceCoefficient",
      0,
      5,
    ),
    rearDownforceCoefficient: readNumber(
      input,
      "rearDownforceCoefficient",
      "car.aero.rearDownforceCoefficient",
      0,
      5,
    ),
    groundEffect: {
      minRideHeightM,
      maxRideHeightM,
      frontGain: readNumber(
        groundEffectInput,
        "frontGain",
        "car.aero.groundEffect.frontGain",
        0,
        2,
      ),
      rearGain: readNumber(
        groundEffectInput,
        "rearGain",
        "car.aero.groundEffect.rearGain",
        0,
        2,
      ),
    },
  };
}

function validateDifferential(
  input: Record<string, unknown>,
): DifferentialDefinition {
  const type = readEnum(
    input,
    "type",
    ["open", "lsd"] as const,
    "car.drivetrain.differential.type",
  );
  if (type === "open") {
    return { type };
  }
  return {
    type,
    preloadNm: readNumber(
      input,
      "preloadNm",
      "car.drivetrain.differential.preloadNm",
      0,
      5000,
    ),
    powerRampDeg: readNumber(
      input,
      "powerRampDeg",
      "car.drivetrain.differential.powerRampDeg",
      0,
      90,
    ),
    coastRampDeg: readNumber(
      input,
      "coastRampDeg",
      "car.drivetrain.differential.coastRampDeg",
      0,
      90,
    ),
  };
}

function validateTurbo(input: Record<string, unknown>): TurboDefinition {
  return {
    maxBoostBar: readNumber(
      input,
      "maxBoostBar",
      "car.drivetrain.turbo.maxBoostBar",
      0,
      4,
    ),
    spoolRpm: readNumber(
      input,
      "spoolRpm",
      "car.drivetrain.turbo.spoolRpm",
      500,
      10000,
    ),
    spoolTimeSeconds: readNumber(
      input,
      "spoolTimeSeconds",
      "car.drivetrain.turbo.spoolTimeSeconds",
      0.05,
      5,
    ),
    torqueMultiplier: readNumber(
      input,
      "torqueMultiplier",
      "car.drivetrain.turbo.torqueMultiplier",
      1,
      3,
    ),
  };
}

function validateDrivetrain(
  input: Record<string, unknown>,
): DrivetrainDefinition {
  const engineInput = asObject(input.engine, "car.drivetrain.engine");
  const idleRpm = readNumber(
    engineInput,
    "idleRpm",
    "car.drivetrain.engine.idleRpm",
    100,
    5000,
  );
  const redlineRpm = readNumber(
    engineInput,
    "redlineRpm",
    "car.drivetrain.engine.redlineRpm",
    idleRpm + 1,
    20000,
  );
  const torqueCurveInput = asArray(
    engineInput.torqueCurve,
    "car.drivetrain.engine.torqueCurve",
  );
  if (torqueCurveInput.length < 2) {
    throw new Error(
      "car.drivetrain.engine.torqueCurve: need at least two points.",
    );
  }

  const torqueCurve: EngineTorquePoint[] = [];
  for (const [index, value] of torqueCurveInput.entries()) {
    const path = `car.drivetrain.engine.torqueCurve[${index}]`;
    const point = asObject(value, path);
    const rpm = readNumber(point, "rpm", `${path}.rpm`, 1, 20000);
    const previous = torqueCurve[index - 1];
    if (previous && rpm <= previous.rpm) {
      throw new Error(`${path}.rpm: must increase monotonically.`);
    }
    torqueCurve.push({
      rpm,
      torqueNm: readNumber(point, "torqueNm", `${path}.torqueNm`, 0, 5000),
    });
  }
  const lastPoint = torqueCurve[torqueCurve.length - 1];
  if (lastPoint && lastPoint.rpm > redlineRpm) {
    throw new Error(
      "car.drivetrain.engine.torqueCurve: last rpm must not exceed redlineRpm.",
    );
  }

  const gearboxInput = asObject(
    input.gearbox,
    "car.drivetrain.gearbox",
  );
  const gearRatiosInput = asArray(
    gearboxInput.gearRatios,
    "car.drivetrain.gearbox.gearRatios",
  );
  if (gearRatiosInput.length < 1 || gearRatiosInput.length > 8) {
    throw new Error(
      "car.drivetrain.gearbox.gearRatios: expected between 1 and 8 gears.",
    );
  }
  const gearRatios = gearRatiosInput.map((value, index) =>
    readFiniteNumber(
      value,
      `car.drivetrain.gearbox.gearRatios[${index}]`,
      0.01,
    ),
  );

  const brakesInput = asObject(input.brakes, "car.drivetrain.brakes");
  const turbo =
    input.turbo === undefined
      ? undefined
      : validateTurbo(asObject(input.turbo, "car.drivetrain.turbo"));

  return {
    layout: readEnum(
      input,
      "layout",
      ["fwd", "rwd", "awd"] as const,
      "car.drivetrain.layout",
    ),
    engine: {
      idleRpm,
      redlineRpm,
      torqueCurve,
    },
    ...(turbo ? { turbo } : {}),
    gearbox: {
      gearRatios,
      reverseRatio: readNumber(
        gearboxInput,
        "reverseRatio",
        "car.drivetrain.gearbox.reverseRatio",
        0.01,
      ),
      finalDrive: readNumber(
        gearboxInput,
        "finalDrive",
        "car.drivetrain.gearbox.finalDrive",
        0.01,
      ),
      efficiency: readNumber(
        gearboxInput,
        "efficiency",
        "car.drivetrain.gearbox.efficiency",
        0,
        1,
      ),
      shiftTimeSeconds: readNumber(
        gearboxInput,
        "shiftTimeSeconds",
        "car.drivetrain.gearbox.shiftTimeSeconds",
        0,
        2,
      ),
    },
    brakes: {
      maxTorqueNm: readNumber(
        brakesInput,
        "maxTorqueNm",
        "car.drivetrain.brakes.maxTorqueNm",
        1,
      ),
      biasFront: readNumber(
        brakesInput,
        "biasFront",
        "car.drivetrain.brakes.biasFront",
        0,
        1,
      ),
      handbrakeTorqueNm: readNumber(
        brakesInput,
        "handbrakeTorqueNm",
        "car.drivetrain.brakes.handbrakeTorqueNm",
        0,
      ),
    },
    differential: validateDifferential(
      asObject(input.differential, "car.drivetrain.differential"),
    ),
  };
}

function readSetupRange(
  input: Record<string, unknown>,
  key: string,
  path: string,
): SetupRange {
  const value = asObject(input[key], path);
  const min = readNumber(value, "min", `${path}.min`);
  const max = readNumber(value, "max", `${path}.max`);
  const step = readNumber(value, "step", `${path}.step`, 0);
  if (min >= max || step <= 0) {
    throw new Error(`${path}: expected min < max and step > 0.`);
  }
  return { min, max, step };
}

function readOptionalNumber(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min: number,
  max: number,
): number | undefined {
  if (input[key] === undefined) {
    return undefined;
  }
  return readNumber(input, key, path, min, max);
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

function asArray(input: unknown, path: string): unknown[] {
  if (!Array.isArray(input)) {
    throw new Error(`${path}: expected an array.`);
  }
  return input;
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

function readBoolean(
  input: Record<string, unknown>,
  key: string,
  path: string,
): boolean {
  const value = input[key];
  if (typeof value !== "boolean") {
    throw new Error(`${path}: expected a boolean.`);
  }
  return value;
}

function readNumber(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  return readFiniteNumber(input[key], path, min, max);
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

function readInteger(
  input: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const value = readNumber(input, key, path);
  if (!Number.isInteger(value)) {
    throw new Error(`${path}: expected an integer.`);
  }
  return value;
}

function readVec3(
  input: Record<string, unknown>,
  key: string,
  path: string,
): Vec3 {
  const value = asArray(input[key], path);
  if (value.length !== 3) {
    throw new Error(`${path}: expected three numbers.`);
  }
  return [
    readFiniteNumber(value[0], `${path}[0]`, -Infinity),
    readFiniteNumber(value[1], `${path}[1]`, -Infinity),
    readFiniteNumber(value[2], `${path}[2]`, -Infinity),
  ];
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

function readEnumValue<const T extends readonly string[]>(
  value: string,
  allowed: T,
  path: string,
): T[number] {
  if (!allowed.includes(value)) {
    throw new Error(`${path}: expected one of ${allowed.join(", ")}.`);
  }
  return value as T[number];
}
