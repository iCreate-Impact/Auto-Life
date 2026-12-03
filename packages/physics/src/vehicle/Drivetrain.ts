import type {
  BrakeDefinition,
  EngineDefinition,
  GearboxDefinition,
} from "@auto-life/shared";

const RPM_PER_RAD_PER_SECOND = 60 / (Math.PI * 2);

export function sampleEngineTorqueNm(
  engine: EngineDefinition,
  rpm: number,
): number {
  const curve = engine.torqueCurve;
  const first = curve[0];
  if (!first) {
    return 0;
  }
  if (rpm <= first.rpm) {
    return first.torqueNm;
  }

  for (let index = 1; index < curve.length; index += 1) {
    const upper = curve[index];
    const lower = curve[index - 1];
    if (!upper || !lower) {
      continue;
    }
    if (rpm <= upper.rpm) {
      const span = upper.rpm - lower.rpm;
      const t = span > 0 ? (rpm - lower.rpm) / span : 0;
      return lower.torqueNm + (upper.torqueNm - lower.torqueNm) * t;
    }
  }

  return curve[curve.length - 1]?.torqueNm ?? 0;
}

export function gearRatioFor(
  gearbox: GearboxDefinition,
  gear: number,
): number {
  if (gear === -1) {
    return -gearbox.reverseRatio;
  }
  if (gear < 1 || gear > gearbox.gearRatios.length) {
    return 0;
  }
  return gearbox.gearRatios[gear - 1] ?? 0;
}

export function engineRpmFromWheelSpeed(
  wheelAngularSpeedRadS: number,
  gearbox: GearboxDefinition,
  gear: number,
): number {
  const ratio =
    Math.abs(gearRatioFor(gearbox, gear)) * gearbox.finalDrive;
  return Math.max(
    0,
    Math.abs(wheelAngularSpeedRadS) * ratio * RPM_PER_RAD_PER_SECOND,
  );
}

export function wheelAngularSpeedFromEngineRpm(
  rpm: number,
  gearbox: GearboxDefinition,
  gear: number,
): number {
  const ratio = gearRatioFor(gearbox, gear) * gearbox.finalDrive;
  if (Math.abs(ratio) <= 0) {
    return 0;
  }
  return (rpm / RPM_PER_RAD_PER_SECOND) / ratio;
}

/**
 * Torque delivered to one driven wheel. The open differential splits equally;
 * the differential only changes how torque is distributed, not the total.
 */
export function driveTorquePerDrivenWheelNm(
  engine: EngineDefinition,
  gearbox: GearboxDefinition,
  gear: number,
  rpm: number,
  throttle: number,
  drivenWheelCount: number,
): number {
  if (drivenWheelCount <= 0 || throttle <= 0) {
    return 0;
  }
  if (rpm >= engine.redlineRpm) {
    return 0;
  }
  const ratio = gearRatioFor(gearbox, gear);
  if (Math.abs(ratio) <= 0) {
    return 0;
  }
  const engineTorqueNm =
    sampleEngineTorqueNm(engine, Math.max(engine.idleRpm, rpm)) *
    Math.min(1, Math.max(0, throttle));
  const totalWheelTorqueNm =
    engineTorqueNm * ratio * gearbox.finalDrive * gearbox.efficiency;
  return totalWheelTorqueNm / drivenWheelCount;
}

/** Brake torque at one wheel, split by axle bias. Reverse gear is ignored. */
export function brakeTorquePerWheelNm(
  brakes: BrakeDefinition,
  brakeInput: number,
  handbrake: boolean,
  axle: "front" | "rear",
): number {
  const input = Math.min(1, Math.max(0, brakeInput));
  const axleShare =
    axle === "front" ? brakes.biasFront : 1 - brakes.biasFront;
  let torque = brakes.maxTorqueNm * input * axleShare * 0.5;
  if (handbrake && axle === "rear") {
    torque += brakes.handbrakeTorqueNm * 0.5;
  }
  return torque;
}
