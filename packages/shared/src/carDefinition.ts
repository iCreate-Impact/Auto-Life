/**
 * Versioned, runtime-validated car definition.
 *
 * SI units. Right-handed axes: +X left, +Y up, +Z forward, matching Three.js
 * and Rapier. Steering input is driver-relative, so +1 right rotates the front
 * wheels negatively about +Y. The Pacejka B/C/D/E set is the single source of
 * truth for tire grip; no separate mu or peak-slip values are stored. Derived
 * values belong in telemetry, not in the authored schema.
 */

import prototypeCarJson from "./cars/prototypeCar.json";

export const CAR_SCHEMA_VERSION = 1;
export const CAR_WHEEL_IDS = [
  "frontLeft",
  "frontRight",
  "rearLeft",
  "rearRight",
] as const;

export type CarWheelId = (typeof CAR_WHEEL_IDS)[number];
export type DrivetrainLayout = "fwd" | "rwd" | "awd";
export type TireCompound = "street" | "sport" | "slick";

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

export interface TireDefinition {
  readonly compound: TireCompound;
  readonly pacejka: {
    readonly longitudinal: PacejkaCoefficients;
    readonly lateral: PacejkaCoefficients;
  };
  readonly rollingResistanceCoefficient: number;
  readonly relaxationLengthM: number;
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

export interface DrivetrainDefinition {
  readonly layout: DrivetrainLayout;
  readonly engine: EngineDefinition;
  readonly gearbox: GearboxDefinition;
  readonly brakes: BrakeDefinition;
  readonly differential: {
    readonly type: "open";
  };
}

export interface CarDefinition {
  readonly schemaVersion: number;
  readonly id: string;
  readonly name: string;
  readonly chassis: ChassisDefinition;
  readonly suspension: SuspensionDefinition;
  readonly steering: SteeringDefinition;
  readonly wheels: readonly WheelDefinition[];
  readonly tire: TireDefinition;
  readonly drivetrain: DrivetrainDefinition;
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
      `car.schemaVersion: expected ${CAR_SCHEMA_VERSION}, got ${schemaVersion}.`,
    );
  }

  const id = readString(root, "id", "car.id");
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error("car.id: use lowercase letters, digits and hyphens.");
  }
  const name = readString(root, "name", "car.name");
  const chassis = validateChassis(asObject(root.chassis, "car.chassis"));
  const suspension = validateSuspension(
    asObject(root.suspension, "car.suspension"),
  );
  const steering = validateSteering(
    asObject(root.steering, "car.steering"),
  );
  const layout = readEnum(
    asObject(root.drivetrain, "car.drivetrain"),
    "layout",
    ["fwd", "rwd", "awd"] as const,
    "car.drivetrain.layout",
  );
  const wheels = validateWheels(root.wheels, layout);
  const tire = validateTire(asObject(root.tire, "car.tire"));
  const drivetrain = validateDrivetrain(
    asObject(root.drivetrain, "car.drivetrain"),
  );

  return {
    schemaVersion,
    id,
    name,
    chassis,
    suspension,
    steering,
    wheels,
    tire,
    drivetrain,
  };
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
    const shouldDrive = layout === "awd" || (layout === "fwd" ? index < 2 : index >= 2);
    if (wheel.driven !== shouldDrive) {
      throw new Error(
        `car.wheels[${index}].driven: does not match ${layout} drivetrain layout.`,
      );
    }
  }

  return wheels;
}

function validateTire(input: Record<string, unknown>): TireDefinition {
  const pacejka = asObject(input.pacejka, "car.tire.pacejka");
  return {
    compound: readEnum(
      input,
      "compound",
      ["street", "sport", "slick"] as const,
      "car.tire.compound",
    ),
    pacejka: {
      longitudinal: validatePacejka(
        asObject(
          pacejka.longitudinal,
          "car.tire.pacejka.longitudinal",
        ),
        "car.tire.pacejka.longitudinal",
      ),
      lateral: validatePacejka(
        asObject(pacejka.lateral, "car.tire.pacejka.lateral"),
        "car.tire.pacejka.lateral",
      ),
    },
    rollingResistanceCoefficient: readNumber(
      input,
      "rollingResistanceCoefficient",
      "car.tire.rollingResistanceCoefficient",
      0,
      0.1,
    ),
    relaxationLengthM: readNumber(
      input,
      "relaxationLengthM",
      "car.tire.relaxationLengthM",
      0.01,
      2,
    ),
  };
}

function validatePacejka(
  input: Record<string, unknown>,
  path: string,
): PacejkaCoefficients {
  return {
    b: readNumber(input, "b", `${path}.b`, 0.01),
    c: readNumber(input, "c", `${path}.c`, 0.01),
    d: readNumber(input, "d", `${path}.d`, 0.01),
    e: readNumber(input, "e", `${path}.e`, -2, 2),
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
  const differentialInput = asObject(
    input.differential,
    "car.drivetrain.differential",
  );
  const differentialType = readEnum(
    differentialInput,
    "type",
    ["open"] as const,
    "car.drivetrain.differential.type",
  );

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
    differential: {
      type: differentialType,
    },
  };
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
