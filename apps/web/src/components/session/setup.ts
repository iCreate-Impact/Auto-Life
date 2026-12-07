import {
  PROTOTYPE_CAR_DEFINITION,
  type CarSetup,
  type TireCompound,
} from "@auto-life/shared";

export type Axle = "front" | "rear";

const CAR = PROTOTYPE_CAR_DEFINITION;

function clamp(value: number, range: { min: number; max: number }): number {
  if (!Number.isFinite(value)) {
    return range.min;
  }
  return Math.min(range.max, Math.max(range.min, value));
}

function roundToStep(value: number, step: number): number {
  if (!(step > 0)) {
    return value;
  }
  return Math.round(value / step) * step;
}

export function setTireCompound(
  setup: CarSetup,
  compound: TireCompound,
): CarSetup {
  return { ...setup, tire: { ...setup.tire, compound } };
}

export function setTirePressure(
  setup: CarSetup,
  axle: Axle,
  valueKPa: number,
): CarSetup {
  const range = CAR.tireSet.pressureRangeKPa[axle];
  const next = roundToStep(
    clamp(valueKPa, range),
    range.step,
  );
  return {
    ...setup,
    tire: {
      ...setup.tire,
      pressureKPa: { ...setup.tire.pressureKPa, [axle]: next },
    },
  };
}

export function setBrakeBias(setup: CarSetup, biasFront: number): CarSetup {
  const range = CAR.setup.limits.brakes.biasFront;
  return {
    ...setup,
    brakes: {
      biasFront: roundToStep(clamp(biasFront, range), range.step),
    },
  };
}

export function setRearDownforce(
  setup: CarSetup,
  setting: number,
): CarSetup {
  const range = CAR.setup.limits.aero.rearDownforceSetting;
  return {
    ...setup,
    aero: {
      ...setup.aero,
      rearDownforceSetting: roundToStep(clamp(setting, range), range.step),
    },
  };
}

export function pressureRange(axle: Axle) {
  return CAR.tireSet.pressureRangeKPa[axle];
}

export function brakeBiasRange() {
  return CAR.setup.limits.brakes.biasFront;
}

export function rearDownforceRange() {
  return CAR.setup.limits.aero.rearDownforceSetting;
}
