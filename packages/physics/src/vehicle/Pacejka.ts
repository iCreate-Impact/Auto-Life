import type { PacejkaCoefficients } from "@auto-life/shared";

import { atan, hypot, sin } from "../math/trig";

export interface TireForceInput {
  readonly normalLoadN: number;
  readonly slipRatio: number;
  readonly slipAngleRad: number;
  readonly longitudinal: PacejkaCoefficients;
  readonly lateral: PacejkaCoefficients;
  /** Force multiplier from temperature, pressure, wear and setup. */
  readonly longitudinalScale?: number;
  readonly lateralScale?: number;
}

export interface TireForceResult {
  readonly longitudinalForceN: number;
  readonly lateralForceN: number;
  /** 0..1. One means the friction ellipse is fully saturated. */
  readonly frictionUsage: number;
}

/**
 * Magic Formula with the Pacejka B/C/D/E coefficients as the one grip source
 * of truth. D is the peak friction coefficient; there is no separate mu.
 */
export function magicFormula(
  slip: number,
  coefficients: PacejkaCoefficients,
): number {
  const b = coefficients.b;
  const bx = b * slip;
  return (
    coefficients.d *
    sin(
      coefficients.c *
        atan(bx - coefficients.e * (bx - atan(bx))),
    )
  );
}

export function computeTireForces(
  input: TireForceInput,
): TireForceResult {
  const normalLoad = Math.max(0, input.normalLoadN);
  const longitudinalScale = finitePositive(input.longitudinalScale, 1);
  const lateralScale = finitePositive(input.lateralScale, 1);
  const peakLongitudinal =
    Math.max(0.01, Math.abs(input.longitudinal.d)) *
    normalLoad *
    longitudinalScale;
  const peakLateral =
    Math.max(0.01, Math.abs(input.lateral.d)) *
    normalLoad *
    lateralScale;

  let longitudinalForceN = clamp(
    normalLoad *
      longitudinalScale *
      magicFormula(input.slipRatio, input.longitudinal),
    -peakLongitudinal,
    peakLongitudinal,
  );
  let lateralForceN = clamp(
    normalLoad *
      lateralScale *
      magicFormula(input.slipAngleRad, input.lateral),
    -peakLateral,
    peakLateral,
  );

  // Normalized friction ellipse: pure-slip forces may reach their own peak,
  // but combined slip cannot use more than the available friction budget.
  const usage = hypot(
    longitudinalForceN / peakLongitudinal,
    lateralForceN / peakLateral,
  );
  if (usage > 1) {
    longitudinalForceN /= usage;
    lateralForceN /= usage;
  }

  return {
    longitudinalForceN,
    lateralForceN,
    frictionUsage: Math.min(1, usage),
  };
}

/**
 * First-order slip relaxation over travelled distance. Uses a linear approach
 * (distance / length) rather than exp() to keep the physics core portable.
 */
export function relaxSlip(
  current: number,
  target: number,
  distanceM: number,
  relaxationLengthM: number,
): number {
  if (!Number.isFinite(current) || !Number.isFinite(target)) {
    return target;
  }
  if (relaxationLengthM <= 0) {
    return target;
  }
  const alpha = Math.min(
    1,
    Math.max(0, distanceM / relaxationLengthM),
  );
  return current + (target - current) * alpha;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finitePositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}
