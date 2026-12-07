/**
 * Ghost format.
 *
 * A stored ghost is an input trace (deterministic re-simulation), not a pose
 * recording. At load the worker replays it once and builds a precomputed pose
 * track; playback only samples that pose track. This avoids a second live sim
 * while the player is driving and keeps the stored data compressible.
 *
 * Pose tracks are runtime artifacts and are deliberately not serialized.
 */

import type { Vec3 } from "./carDefinition";
import type { LapSummary } from "./lap";
import type { SimReplayRecording } from "./simReplay";

export const GHOST_SCHEMA_VERSION = 2;
export const GHOST_POSE_TRACK_VERSION = 1;
export const GHOST_POSE_SAMPLE_HZ = 60;

export interface GhostDefinition {
  readonly schemaVersion: 2;
  readonly id: string;
  readonly trackId: string;
  readonly trackRevision: number;
  /** Stable identity of the exact track data used for the lap. */
  readonly trackHash: string;
  readonly carId: string;
  readonly setupHash: string;
  readonly lap: LapSummary;
  readonly recording: SimReplayRecording;
}

export interface GhostPoseSampleOut {
  positionM: [number, number, number];
  rotation: [number, number, number, number];
  speedMs: number;
  gear: number;
}

export function createGhostId(lap: LapSummary, trackHash: string): string {
  const timeMs = Math.round((lap.lapTimeSeconds ?? 0) * 1000);
  return `ghost-${lap.trackId}-${trackHash}-${lap.lapNumber}-${timeMs}-${lap.finishTick ?? 0}`;
}

export interface GhostPoseColumns {
  /** Fixed simulation tick at which this pose was sampled. */
  readonly tick: Uint32Array;
  readonly tSeconds: Float32Array;
  readonly positionX: Float32Array;
  readonly positionY: Float32Array;
  readonly positionZ: Float32Array;
  readonly quaternionX: Float32Array;
  readonly quaternionY: Float32Array;
  readonly quaternionZ: Float32Array;
  readonly quaternionW: Float32Array;
  readonly speedMs: Float32Array;
  readonly gear: Uint8Array;
}

export interface GhostPoseTrack {
  readonly schemaVersion: 1;
  readonly sampleHz: number;
  readonly capacity: number;
  sampleCount: number;
  durationSeconds: number;
  readonly columns: GhostPoseColumns;
}

export interface GhostPoseSample {
  readonly tick: number;
  readonly tSeconds: number;
  readonly positionM: Vec3;
  readonly rotation: readonly [number, number, number, number];
  readonly speedMs: number;
  readonly gear: number;
}

export function createGhostPoseTrack(
  capacity: number,
  sampleHz = GHOST_POSE_SAMPLE_HZ,
): GhostPoseTrack {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Error("ghostPoseTrack.capacity: expected a positive integer.");
  }
  if (sampleHz <= 0) {
    throw new Error("ghostPoseTrack.sampleHz: expected a positive value.");
  }
  return {
    schemaVersion: GHOST_POSE_TRACK_VERSION,
    sampleHz,
    capacity,
    sampleCount: 0,
    durationSeconds: 0,
    columns: {
      tick: new Uint32Array(capacity),
      tSeconds: new Float32Array(capacity),
      positionX: new Float32Array(capacity),
      positionY: new Float32Array(capacity),
      positionZ: new Float32Array(capacity),
      quaternionX: new Float32Array(capacity),
      quaternionY: new Float32Array(capacity),
      quaternionZ: new Float32Array(capacity),
      quaternionW: new Float32Array(capacity),
      speedMs: new Float32Array(capacity),
      gear: new Uint8Array(capacity),
    },
  };
}

export function ghostPoseTrackBytes(track: GhostPoseTrack): number {
  return Object.values(track.columns).reduce(
    (total, column) => total + column.byteLength,
    0,
  );
}

/**
 * Samples a precomputed pose track without allocating. Positions are lerped and
 * quaternions are nlerped; the caller only needs visual smoothness.
 */
export function sampleGhostPose(
  track: GhostPoseTrack,
  tSeconds: number,
  out: GhostPoseSampleOut,
): boolean {
  const count = track.sampleCount;
  if (count <= 0) {
    return false;
  }
  const times = track.columns.tSeconds;
  if (tSeconds <= (times[0] ?? 0)) {
    return copyGhostPose(track, 0, out);
  }
  const lastIndex = count - 1;
  if (tSeconds >= (times[lastIndex] ?? 0)) {
    return copyGhostPose(track, lastIndex, out);
  }

  let low = 0;
  let high = lastIndex;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if ((times[middle] ?? 0) <= tSeconds) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const startTime = times[low] ?? 0;
  const endTime = times[high] ?? startTime;
  const span = endTime - startTime;
  const fraction = span > 1e-9 ? (tSeconds - startTime) / span : 0;
  const columns = track.columns;
  out.positionM[0] = lerp(columns.positionX[low] ?? 0, columns.positionX[high] ?? 0, fraction);
  out.positionM[1] = lerp(columns.positionY[low] ?? 0, columns.positionY[high] ?? 0, fraction);
  out.positionM[2] = lerp(columns.positionZ[low] ?? 0, columns.positionZ[high] ?? 0, fraction);
  out.rotation[0] = lerp(columns.quaternionX[low] ?? 0, columns.quaternionX[high] ?? 0, fraction);
  out.rotation[1] = lerp(columns.quaternionY[low] ?? 0, columns.quaternionY[high] ?? 0, fraction);
  out.rotation[2] = lerp(columns.quaternionZ[low] ?? 0, columns.quaternionZ[high] ?? 0, fraction);
  out.rotation[3] = lerp(columns.quaternionW[low] ?? 1, columns.quaternionW[high] ?? 1, fraction);
  normalizeQuaternion(out.rotation);
  out.speedMs = lerp(columns.speedMs[low] ?? 0, columns.speedMs[high] ?? 0, fraction);
  out.gear = columns.gear[fraction < 0.5 ? low : high] ?? 0;
  return true;
}

function copyGhostPose(
  track: GhostPoseTrack,
  index: number,
  out: GhostPoseSampleOut,
): boolean {
  const columns = track.columns;
  out.positionM[0] = columns.positionX[index] ?? 0;
  out.positionM[1] = columns.positionY[index] ?? 0;
  out.positionM[2] = columns.positionZ[index] ?? 0;
  out.rotation[0] = columns.quaternionX[index] ?? 0;
  out.rotation[1] = columns.quaternionY[index] ?? 0;
  out.rotation[2] = columns.quaternionZ[index] ?? 0;
  out.rotation[3] = columns.quaternionW[index] ?? 1;
  normalizeQuaternion(out.rotation);
  out.speedMs = columns.speedMs[index] ?? 0;
  out.gear = columns.gear[index] ?? 0;
  return true;
}

function normalizeQuaternion(q: [number, number, number, number]): void {
  const length = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  if (length < 1e-9) {
    q[0] = 0;
    q[1] = 0;
    q[2] = 0;
    q[3] = 1;
    return;
  }
  q[0] /= length;
  q[1] /= length;
  q[2] /= length;
  q[3] /= length;
}

function lerp(a: number, b: number, fraction: number): number {
  return a + (b - a) * fraction;
}
