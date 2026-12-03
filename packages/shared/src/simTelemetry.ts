/**
 * Low-rate diagnostic snapshot of the vehicle model. This is UI/telemetry data
 * only: the deterministic simulation never reads it back.
 */

import type { GearboxMode } from "./input";
import { SIM_WHEEL_COUNT } from "./simState";

export const SIM_TELEMETRY_VERSION = 2;

export interface SimTireTelemetry {
  wheelIndex: number;
  slipRatio: number;
  slipAngleRad: number;
  normalLoadN: number;
  longitudinalForceN: number;
  lateralForceN: number;
  frictionUsage: number;
  angularVelocityRadS: number;
  contact: boolean;
}

export interface SimTelemetry {
  v: typeof SIM_TELEMETRY_VERSION;
  tick: number;
  simTimeSeconds: number;
  gear: number;
  gearboxMode: GearboxMode;
  engineRpm: number;
  engineTorqueNm: number;
  driveTorquePerWheelNm: number;
  wheels: SimTireTelemetry[];
}

export function createTireTelemetry(): SimTireTelemetry {
  return {
    wheelIndex: 0,
    slipRatio: 0,
    slipAngleRad: 0,
    normalLoadN: 0,
    longitudinalForceN: 0,
    lateralForceN: 0,
    frictionUsage: 0,
    angularVelocityRadS: 0,
    contact: false,
  };
}

export function createSimTelemetry(): SimTelemetry {
  return {
    v: SIM_TELEMETRY_VERSION,
    tick: 0,
    simTimeSeconds: 0,
    gear: 1,
    gearboxMode: "auto",
    engineRpm: 0,
    engineTorqueNm: 0,
    driveTorquePerWheelNm: 0,
    wheels: Array.from({ length: SIM_WHEEL_COUNT }, createTireTelemetry),
  };
}
