/**
 * Deterministic tire surface/core thermal, pressure and wear state.
 *
 * The compound table in @auto-life/shared owns the coefficients. This module
 * only integrates those coefficients and turns the resulting state into force
 * multipliers. It never defines a second mu or a second peak-slip curve.
 */

import type { TireCompoundDefinition } from "@auto-life/shared";

export const TIRE_AMBIENT_TEMP_C = 20;

const HEAT_WORK_SCALE = 20;
const SURFACE_HEAT_PENALTY = 0.12;
const CORE_HEAT_PENALTY = 0.08;
const MIN_GRIP_SCALE = 0.2;
const MAX_GRIP_SCALE = 1.3;

export interface TireThermalState {
  surfaceTempC: number;
  coreTempC: number;
  pressureKPa: number;
  /** Cold fill pressure; pressureKPa is derived from this and core heat. */
  coldPressureKPa: number;
  wear01: number;
}

export interface TireGripScales {
  longitudinal: number;
  lateral: number;
}

export function initializeTireThermal(
  state: TireThermalState,
  compound: TireCompoundDefinition,
  coldPressureKPa: number,
  ambientTempC = TIRE_AMBIENT_TEMP_C,
): void {
  state.surfaceTempC = ambientTempC;
  state.coreTempC = ambientTempC;
  state.coldPressureKPa = coldPressureKPa;
  state.wear01 = 0;
  state.pressureKPa = pressureFor(
    compound,
    state.coreTempC,
    coldPressureKPa,
    ambientTempC,
  );
}

export function updateTireThermal(
  state: TireThermalState,
  compound: TireCompoundDefinition,
  frictionUsage: number,
  slipSpeedMs: number,
  normalLoadN: number,
  dtSeconds: number,
  ambientTempC = TIRE_AMBIENT_TEMP_C,
): void {
  const thermal = compound.thermal;
  const usage = clamp(frictionUsage, 0, 1);
  const loadFactor = clamp(normalLoadN / 4_000, 0, 2);
  const slipFactor = 0.25 + clamp(slipSpeedMs, 0, 30) * 0.35;

  const heatGainC =
    thermal.surface.heatGainPerSlip *
    usage *
    loadFactor *
    slipFactor *
    HEAT_WORK_SCALE *
    dtSeconds;
  const surfaceCoolingC =
    thermal.surface.coolingPerSecond *
    Math.max(0, state.surfaceTempC - ambientTempC) *
    dtSeconds;
  const coreTransferC =
    thermal.core.heatTransferPerSecond *
    (state.surfaceTempC - state.coreTempC) *
    dtSeconds;
  const coreCoolingC =
    thermal.core.coolingPerSecond *
    Math.max(0, state.coreTempC - ambientTempC) *
    dtSeconds;

  state.surfaceTempC = clamp(
    state.surfaceTempC + heatGainC - surfaceCoolingC,
    ambientTempC,
    thermal.surface.maxTempC + 30,
  );
  state.coreTempC = clamp(
    state.coreTempC + coreTransferC - coreCoolingC,
    ambientTempC,
    thermal.core.maxTempC + 20,
  );

  const outsideWindow =
    Math.abs(state.surfaceTempC - thermal.surface.optimalTempC) >
    thermal.surface.windowC;
  const wearMultiplier = outsideWindow
    ? thermal.wear.temperatureMultiplier
    : 1;
  state.wear01 = clamp(
    state.wear01 +
      thermal.wear.ratePerFrictionUsage *
        usage *
        Math.max(0.25, loadFactor) *
        wearMultiplier *
        dtSeconds,
    0,
    1,
  );

  state.pressureKPa = pressureFor(
    compound,
    state.coreTempC,
    state.coldPressureKPa,
    ambientTempC,
  );
}

export function computeTireGripScales(
  state: TireThermalState,
  compound: TireCompoundDefinition,
  camberRad: number,
  out: TireGripScales,
): void {
  const thermal = compound.thermal;
  const surfacePenalty = temperaturePenalty(
    state.surfaceTempC,
    thermal.surface.optimalTempC,
    thermal.surface.windowC,
  );
  const corePenalty = temperaturePenalty(
    state.coreTempC,
    thermal.core.optimalTempC,
    thermal.surface.windowC,
  );
  const temperatureScale =
    1 -
    surfacePenalty * SURFACE_HEAT_PENALTY -
    corePenalty * CORE_HEAT_PENALTY;
  const pressureScale = clamp(
    1 -
      Math.abs(state.pressureKPa - thermal.pressure.optimalKPa) *
        thermal.pressure.gripSensitivityPerKPa,
    0.7,
    1.02,
  );
  const wearScale =
    1 - state.wear01 * thermal.wear.gripLossAtFullWear;
  const camberLateralScale =
    camberRad < 0
      ? 1 - camberRad * 1.2
      : 1 - camberRad * 0.8;
  const camberLongitudinalScale = 1 - Math.abs(camberRad) * 0.35;

  out.longitudinal = clamp(
    temperatureScale *
      pressureScale *
      wearScale *
      camberLongitudinalScale,
    MIN_GRIP_SCALE,
    MAX_GRIP_SCALE,
  );
  out.lateral = clamp(
    temperatureScale *
      pressureScale *
      wearScale *
      camberLateralScale,
    MIN_GRIP_SCALE,
    MAX_GRIP_SCALE,
  );
}

export function createTireThermalState(): TireThermalState {
  return {
    surfaceTempC: TIRE_AMBIENT_TEMP_C,
    coreTempC: TIRE_AMBIENT_TEMP_C,
    pressureKPa: 0,
    coldPressureKPa: 0,
    wear01: 0,
  };
}

function pressureFor(
  compound: TireCompoundDefinition,
  coreTempC: number,
  coldPressureKPa: number,
  ambientTempC: number,
): number {
  const heatRiseC = Math.max(0, coreTempC - ambientTempC);
  return (
    coldPressureKPa +
    heatRiseC * compound.thermal.pressure.heatGainKPaPerC
  );
}

function temperaturePenalty(
  temperatureC: number,
  optimalTempC: number,
  windowC: number,
): number {
  const normalized =
    Math.abs(temperatureC - optimalTempC) / Math.max(1, windowC);
  return Math.min(1, normalized * normalized);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}
