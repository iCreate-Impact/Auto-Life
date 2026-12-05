/**
 * Recorded-lap telemetry.
 *
 * Columns are struct-of-arrays and preallocated Float32Array/Uint8Array data,
 * never an array of per-sample objects. JSON export is a debugging aid only;
 * the canonical recording is the column store.
 */

import type { SessionKind } from "./lap";

export const TELEMETRY_RECORDING_VERSION = 1;
export const TELEMETRY_WHEEL_COUNT = 4;
export const TELEMETRY_WHEEL_STRIDE = TELEMETRY_WHEEL_COUNT;

export const TELEMETRY_SURFACE_CODES = {
  asphalt: 0,
  wetAsphalt: 6,
  kerb: 1,
  grass: 2,
  dirt: 3,
  gravel: 4,
  concrete: 5,
  unknown: 255,
} as const;

export type TelemetrySurfaceCode =
  (typeof TELEMETRY_SURFACE_CODES)[keyof typeof TELEMETRY_SURFACE_CODES];

export interface TelemetryLapMeta {
  readonly trackId: string;
  readonly trackRevision: number;
  readonly carId: string;
  readonly setupHash: string;
  readonly lapNumber: number;
  readonly sessionKind: SessionKind;
  readonly sampleRateHz: number;
}

export interface TelemetryColumns {
  readonly tick: Float32Array;
  readonly tSeconds: Float32Array;
  readonly sM: Float32Array;
  readonly speedMs: Float32Array;
  readonly throttle: Float32Array;
  readonly brake: Float32Array;
  readonly steer: Float32Array;
  readonly gear: Float32Array;
  readonly engineRpm: Float32Array;
  readonly engineTorqueNm: Float32Array;
  readonly longitudinalAccelMs2: Float32Array;
  readonly lateralAccelMs2: Float32Array;
  readonly aeroDragN: Float32Array;
  readonly downforceFrontN: Float32Array;
  readonly downforceRearN: Float32Array;

  /** Each wheel column has capacity * TELEMETRY_WHEEL_STRIDE entries. */
  readonly wheelSurfaceTempC: Float32Array;
  readonly wheelCoreTempC: Float32Array;
  readonly wheelPressureKPa: Float32Array;
  readonly wheelWear01: Float32Array;
  readonly wheelNormalLoadN: Float32Array;
  readonly wheelSlipRatio: Float32Array;
  readonly wheelSlipAngleRad: Float32Array;
  readonly wheelFrictionUsage: Float32Array;
  readonly wheelLongitudinalForceN: Float32Array;
  readonly wheelLateralForceN: Float32Array;
  readonly wheelContact: Uint8Array;
  readonly wheelSurface: Uint8Array;
}

export interface TelemetryLap {
  readonly schemaVersion: 1;
  readonly meta: TelemetryLapMeta;
  readonly capacity: number;
  /** Number of samples written; never greater than capacity. */
  sampleCount: number;
  readonly columns: TelemetryColumns;
}

export function createTelemetryLap(
  meta: TelemetryLapMeta,
  capacity: number,
): TelemetryLap {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Error("telemetry.capacity: expected a positive integer.");
  }
  if (meta.sampleRateHz !== 30 && meta.sampleRateHz !== 60) {
    throw new Error("telemetry.meta.sampleRateHz: expected 30 or 60.");
  }
  const wheelLength = capacity * TELEMETRY_WHEEL_STRIDE;
  return {
    schemaVersion: TELEMETRY_RECORDING_VERSION,
    meta,
    capacity,
    sampleCount: 0,
    columns: {
      tick: new Float32Array(capacity),
      tSeconds: new Float32Array(capacity),
      sM: new Float32Array(capacity),
      speedMs: new Float32Array(capacity),
      throttle: new Float32Array(capacity),
      brake: new Float32Array(capacity),
      steer: new Float32Array(capacity),
      gear: new Float32Array(capacity),
      engineRpm: new Float32Array(capacity),
      engineTorqueNm: new Float32Array(capacity),
      longitudinalAccelMs2: new Float32Array(capacity),
      lateralAccelMs2: new Float32Array(capacity),
      aeroDragN: new Float32Array(capacity),
      downforceFrontN: new Float32Array(capacity),
      downforceRearN: new Float32Array(capacity),
      wheelSurfaceTempC: new Float32Array(wheelLength),
      wheelCoreTempC: new Float32Array(wheelLength),
      wheelPressureKPa: new Float32Array(wheelLength),
      wheelWear01: new Float32Array(wheelLength),
      wheelNormalLoadN: new Float32Array(wheelLength),
      wheelSlipRatio: new Float32Array(wheelLength),
      wheelSlipAngleRad: new Float32Array(wheelLength),
      wheelFrictionUsage: new Float32Array(wheelLength),
      wheelLongitudinalForceN: new Float32Array(wheelLength),
      wheelLateralForceN: new Float32Array(wheelLength),
      wheelContact: new Uint8Array(wheelLength),
      wheelSurface: new Uint8Array(wheelLength),
    },
  };
}

export function telemetryWheelIndex(
  sampleIndex: number,
  wheelIndex: number,
): number {
  if (
    !Number.isInteger(sampleIndex) ||
    sampleIndex < 0 ||
    !Number.isInteger(wheelIndex) ||
    wheelIndex < 0 ||
    wheelIndex >= TELEMETRY_WHEEL_COUNT
  ) {
    throw new Error("telemetry: invalid sample or wheel index.");
  }
  return sampleIndex * TELEMETRY_WHEEL_STRIDE + wheelIndex;
}

export function telemetryLapBytes(lap: TelemetryLap): number {
  return Object.values(lap.columns).reduce(
    (total, column) => total + column.byteLength,
    0,
  );
}

/**
 * Debug-only JSON shape. Do not use this as the canonical lap recording.
 */
export interface TelemetryLapDebugJson {
  readonly schemaVersion: 1;
  readonly meta: TelemetryLapMeta;
  readonly samples: readonly Record<string, number | boolean>[];
}
