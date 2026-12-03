/**
 * Deterministic centreline sampling for TrackDefinition.
 *
 * Reference algorithm for B, the renderer and ghost playback:
 * - centripetal Catmull-Rom, alpha = 0.5, evaluated per control-point segment;
 * - open tracks duplicate the endpoint control point for the tangent;
 * - closed tracks wrap P0/P3 and include one closing sample at s = length;
 * - width and banking are linear between control points;
 * - arc length is measured on a dense deterministic polyline, then resampled
 *   at `spline.sampleSpacingM`; no random or time-dependent values are used.
 */

import type { TrackSplineDefinition } from "./trackDefinition";
import type { Vec3 } from "./carDefinition";

const EPSILON = 1e-6;
const MIN_DENSE_STEP_M = 0.05;
const MAX_DENSE_STEPS_PER_SEGMENT = 4096;

type MutableVec3 = [number, number, number];

export interface TrackSample {
  readonly sM: number;
  readonly positionM: Vec3;
  readonly tangentM: Vec3;
  readonly widthM: number;
  readonly bankingRad: number;
}

export interface TrackSamplingResult {
  readonly samples: readonly TrackSample[];
  readonly lengthM: number;
}

interface DensePoint {
  readonly positionM: MutableVec3;
  readonly widthM: number;
  readonly bankingRad: number;
  readonly sM: number;
  tangentM: MutableVec3;
}

export function sampleTrackSpline(
  spline: TrackSplineDefinition,
  closed: boolean,
): TrackSamplingResult {
  const points = spline.points;
  if (points.length < 2) {
    throw new Error("track.spline.points: need at least two points.");
  }
  if (closed && points.length < 3) {
    throw new Error("track.spline.points: a closed track needs three points.");
  }
  if (!(spline.sampleSpacingM > 0)) {
    throw new Error("track.spline.sampleSpacingM: expected a positive value.");
  }

  const segmentCount = closed ? points.length : points.length - 1;
  const dense: DensePoint[] = [];
  let accumulatedS = 0;
  let previous: MutableVec3 | null = null;

  for (let segment = 0; segment < segmentCount; segment += 1) {
    const p1 = points[segment];
    const p2 = points[(segment + 1) % points.length];
    const p0 = closed
      ? points[(segment - 1 + points.length) % points.length]
      : segment === 0
        ? p1
        : points[segment - 1];
    const p3 = closed
      ? points[(segment + 2) % points.length]
      : segment + 2 < points.length
        ? points[segment + 2]
        : p2;

    const approximateLengthM = distance(p1.positionM, p2.positionM);
    const denseStepM = Math.max(
      MIN_DENSE_STEP_M,
      spline.sampleSpacingM / 4,
    );
    const steps = clampInteger(
      Math.ceil(approximateLengthM / denseStepM),
      4,
      MAX_DENSE_STEPS_PER_SEGMENT,
    );

    for (let step = 0; step < steps; step += 1) {
      const u = step / steps;
      const positionM = catmullRomCentripetal(
        p0.positionM,
        p1.positionM,
        p2.positionM,
        p3.positionM,
        u,
      );
      if (previous) {
        accumulatedS += distance(previous, positionM);
      }
      dense.push({
        positionM,
        widthM: lerp(p1.widthM, p2.widthM, u),
        bankingRad: lerp(p1.bankingRad, p2.bankingRad, u),
        sM: accumulatedS,
        tangentM: [0, 0, 1],
      });
      previous = positionM;
    }
  }

  const finalPoint = closed
    ? points[0]
    : points[points.length - 1];
  const finalPosition = toMutable(finalPoint.positionM);
  if (previous) {
    accumulatedS += distance(previous, finalPosition);
  }
  dense.push({
    positionM: finalPosition,
    widthM: finalPoint.widthM,
    bankingRad: finalPoint.bankingRad,
    sM: accumulatedS,
    tangentM: [0, 0, 1],
  });

  for (let index = 0; index < dense.length; index += 1) {
    const before = dense[Math.max(0, index - 1)];
    const after = dense[Math.min(dense.length - 1, index + 1)];
    const delta = subtract(after.positionM, before.positionM);
    dense[index].tangentM =
      length(delta) > EPSILON ? normalize(delta) : [0, 0, 1];
  }

  return {
    samples: resample(dense, accumulatedS, spline.sampleSpacingM),
    lengthM: accumulatedS,
  };
}

function resample(
  dense: readonly DensePoint[],
  lengthM: number,
  spacingM: number,
): TrackSample[] {
  if (dense.length === 0 || lengthM <= EPSILON) {
    return [];
  }
  const sampleCount = Math.max(1, Math.ceil(lengthM / spacingM));
  const samples: TrackSample[] = [];
  let denseIndex = 1;

  for (let index = 0; index <= sampleCount; index += 1) {
    const targetS =
      index === sampleCount ? lengthM : Math.min(index * spacingM, lengthM);
    while (
      denseIndex < dense.length - 1 &&
      dense[denseIndex].sM < targetS
    ) {
      denseIndex += 1;
    }
    const before = dense[denseIndex - 1];
    const after = dense[denseIndex];
    const span = after.sM - before.sM;
    const fraction = span > EPSILON ? (targetS - before.sM) / span : 0;
    samples.push({
      sM: targetS,
      positionM: lerpVec3(before.positionM, after.positionM, fraction),
      tangentM: normalize(
        lerpVec3(before.tangentM, after.tangentM, fraction),
      ),
      widthM: lerp(before.widthM, after.widthM, fraction),
      bankingRad: lerp(before.bankingRad, after.bankingRad, fraction),
    });
  }

  return samples;
}

/**
 * Centripetal Catmull-Rom. Distances are raised to alpha = 0.5, so sqrt is the
 * only power used. Degenerate endpoint knots are guarded to EPSILON.
 */
function catmullRomCentripetal(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  u: number,
): MutableVec3 {
  const t0 = 0;
  const t1 = t0 + Math.max(EPSILON, distance(p0, p1));
  const t2 = t1 + Math.max(EPSILON, distance(p1, p2));
  const t3 = t2 + Math.max(EPSILON, distance(p2, p3));
  const t = t1 + (t2 - t1) * u;

  const a1 = blend(p0, p1, t0, t1, t);
  const a2 = blend(p1, p2, t1, t2, t);
  const a3 = blend(p2, p3, t2, t3, t);
  const b1 = blend(a1, a2, t0, t2, t);
  const b2 = blend(a2, a3, t1, t3, t);
  return blend(b1, b2, t1, t2, t);
}

function blend(
  a: Vec3,
  b: Vec3,
  t0: number,
  t1: number,
  t: number,
): MutableVec3 {
  const denominator = Math.max(EPSILON, t1 - t0);
  const wa = (t1 - t) / denominator;
  const wb = (t - t0) / denominator;
  return [
    a[0] * wa + b[0] * wb,
    a[1] * wa + b[1] * wb,
    a[2] * wa + b[2] * wb,
  ];
}

function lerp(a: number, b: number, fraction: number): number {
  return a + (b - a) * fraction;
}

function lerpVec3(a: Vec3, b: Vec3, fraction: number): MutableVec3 {
  return [
    lerp(a[0], b[0], fraction),
    lerp(a[1], b[1], fraction),
    lerp(a[2], b[2], fraction),
  ];
}

function subtract(a: Vec3, b: Vec3): MutableVec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function length(value: Vec3): number {
  return Math.sqrt(
    value[0] * value[0] + value[1] * value[1] + value[2] * value[2],
  );
}

function normalize(value: Vec3): MutableVec3 {
  const magnitude = length(value);
  if (magnitude <= EPSILON) {
    return [0, 0, 1];
  }
  return [value[0] / magnitude, value[1] / magnitude, value[2] / magnitude];
}

function distance(a: Vec3, b: Vec3): number {
  return length(subtract(a, b));
}

function toMutable(value: Vec3): MutableVec3 {
  return [value[0], value[1], value[2]];
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
