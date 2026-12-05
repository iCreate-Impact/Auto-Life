/** Deterministic nearest-centreline projection used by lap timing and limits. */

import type { Vec3 } from "./carDefinition";
import type { TrackDefinition } from "./trackDefinition";
import { sampleTrackSpline, type TrackSample } from "./trackGeometry";

export interface TrackProjection {
  readonly sM: number;
  /** Signed distance from the centreline; positive is left. */
  readonly lateralM: number;
  readonly halfWidthM: number;
  readonly tangentM: Vec3;
  readonly sampleIndex: number;
}

const HINT_WINDOW = 64;
const FULL_SCAN_DISTANCE_M = 50;

export class TrackProjector {
  readonly lengthM: number;
  private readonly samples: readonly TrackSample[];
  private readonly closed: boolean;
  private readonly approximateSpacingM: number;

  constructor(track: TrackDefinition, samples?: readonly TrackSample[]) {
    const sampling = samples
      ? { samples, lengthM: samples[samples.length - 1]?.sM ?? 0 }
      : sampleTrackSpline(track.spline, track.closed);
    if (sampling.samples.length < 2 || !(sampling.lengthM > 0)) {
      throw new Error("trackProjector: a track needs at least two samples.");
    }
    this.samples = sampling.samples;
    this.lengthM = sampling.lengthM;
    this.closed = track.closed;
    this.approximateSpacingM = this.lengthM / (this.samples.length - 1);
  }

  project(position: Vec3, hintSM?: number): TrackProjection {
    const hintIndex =
      hintSM === undefined
        ? null
        : this.indexForS(hintSM);
    let bestIndex = 0;
    let bestDistanceSq = Infinity;

    if (hintIndex !== null) {
      for (let offset = -HINT_WINDOW; offset <= HINT_WINDOW; offset += 1) {
        const index = this.wrapIndex(hintIndex + offset);
        const distanceSq = distanceSquared(position, this.samples[index]);
        if (distanceSq < bestDistanceSq) {
          bestDistanceSq = distanceSq;
          bestIndex = index;
        }
      }
    }

    if (hintIndex === null || bestDistanceSq > FULL_SCAN_DISTANCE_M ** 2) {
      for (let index = 0; index < this.samples.length; index += 1) {
        const distanceSq = distanceSquared(position, this.samples[index]);
        if (distanceSq < bestDistanceSq) {
          bestDistanceSq = distanceSq;
          bestIndex = index;
        }
      }
    }

    const sample = this.samples[bestIndex];
    if (!sample) {
      throw new Error("trackProjector: empty sample set.");
    }
    const tangent = sample.tangentM;
    const left: Vec3 = normalize([
      tangent[2],
      0,
      -tangent[0],
    ]);
    const deltaX = position[0] - sample.positionM[0];
    const deltaZ = position[2] - sample.positionM[2];
    const alongM =
      deltaX * tangent[0] + deltaZ * tangent[2];
    const halfStepM = this.approximateSpacingM * 0.51;
    const projectedSM = this.closed
      ? wrapS(sample.sM + clamp(alongM, -halfStepM, halfStepM), this.lengthM)
      : clamp(sample.sM + alongM, 0, this.lengthM);
    const lateralM =
      deltaX * left[0] + deltaZ * left[2];

    return {
      sM: projectedSM,
      lateralM,
      halfWidthM: sample.widthM * 0.5,
      tangentM: tangent,
      sampleIndex: bestIndex,
    };
  }

  private indexForS(sM: number): number {
    if (!this.closed) {
      return clamp(
        Math.round((sM / this.lengthM) * (this.samples.length - 1)),
        0,
        this.samples.length - 1,
      );
    }
    return this.wrapIndex(
      Math.round((wrapS(sM, this.lengthM) / this.lengthM) *
        (this.samples.length - 1)),
    );
  }

  private wrapIndex(index: number): number {
    if (!this.closed) {
      return clamp(index, 0, this.samples.length - 1);
    }
    const count = this.samples.length - 1;
    return ((index % count) + count) % count;
  }
}

export function wrapS(sM: number, lengthM: number): number {
  if (!(lengthM > 0)) {
    return 0;
  }
  return ((sM % lengthM) + lengthM) % lengthM;
}

/** Shortest signed delta from `fromS` to `toS` on a closed lap. */
export function forwardDeltaS(
  fromS: number,
  toS: number,
  lengthM: number,
): number {
  let delta = toS - fromS;
  if (delta > lengthM * 0.5) {
    delta -= lengthM;
  } else if (delta < -lengthM * 0.5) {
    delta += lengthM;
  }
  return delta;
}

function distanceSquared(position: Vec3, sample: TrackSample): number {
  const dx = position[0] - sample.positionM[0];
  const dy = position[1] - sample.positionM[1];
  const dz = position[2] - sample.positionM[2];
  return dx * dx + dy * dy + dz * dz;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalize(value: Vec3): Vec3 {
  const magnitude = Math.hypot(value[0], value[1], value[2]);
  if (magnitude < 1e-9) {
    return [1, 0, 0];
  }
  return [
    value[0] / magnitude,
    value[1] / magnitude,
    value[2] / magnitude,
  ];
}
