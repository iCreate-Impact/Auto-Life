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

export const GHOST_SCHEMA_VERSION = 1;
export const GHOST_POSE_TRACK_VERSION = 1;
export const GHOST_POSE_SAMPLE_HZ = 60;

export interface GhostDefinition {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly trackId: string;
  readonly trackRevision: number;
  readonly carId: string;
  readonly setupHash: string;
  readonly lap: LapSummary;
  readonly recording: SimReplayRecording;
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
