/**
 * Extension points for systems that are deliberately not part of Phase 0.
 * They receive mutable sample objects owned by the simulation, so later tire
 * temperature, wear, aero and slipstream work can be added without changing
 * the vehicle loop.
 */
export interface TireExtensionSample {
  wheelIndex: number;
  surfaceTempC: number;
  coreTempC: number;
  pressureKPa: number;
  wear01: number;
  slipRatio: number;
  slipAngleRad: number;
  normalLoadN: number;
  frictionUsage: number;
}

export interface AerodynamicsSample {
  speedMs: number;
  yawRateRadS: number;
}

export interface SlipstreamSample {
  speedMs: number;
  lateralOffsetM: number;
}

export interface VehicleExtensionHooks {
  onTireSample?(sample: TireExtensionSample): void;
  onAerodynamics?(sample: AerodynamicsSample): void;
  onSlipstream?(sample: SlipstreamSample): void;
}

const noop = (): void => undefined;

export const NOOP_VEHICLE_EXTENSION_HOOKS: VehicleExtensionHooks =
  Object.freeze({
    onTireSample: noop,
    onAerodynamics: noop,
    onSlipstream: noop,
  });
