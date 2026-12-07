import type { TrackDefinition } from "./trackDefinition";
import { sampleTrackSpline } from "./trackGeometry";
import { CAR_SPAWN } from "./world";

export interface TrackSpawnPoint {
  readonly positionM: readonly [number, number, number];
  readonly yawRad: number;
}

/**
 * Places the car in the middle pit box of a track, aligned with the pit-lane
 * tangent. The spawn is deterministic and is part of every session recording's
 * initial state contract.
 */
export function createPitBoxSpawn(
  track: TrackDefinition,
  boxIndex?: number,
): TrackSpawnPoint {
  const sampling = sampleTrackSpline(track.spline, track.closed);
  const boxes = track.pitLane?.boxes ?? [];
  if (boxes.length === 0) {
    return CAR_SPAWN;
  }
  const index =
    boxIndex ??
    Math.min(boxes.length - 1, Math.max(0, Math.floor(boxes.length / 2)));
  const box = boxes[index] ?? boxes[0];
  if (!box || !sampling.samples[0]) {
    return CAR_SPAWN;
  }

  let nearest = sampling.samples[0];
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const sample of sampling.samples) {
    const distance = Math.abs(sample.sM - box.sM);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = sample;
    }
  }

  const tangent = nearest.tangentM;
  let leftX = tangent[2];
  let leftZ = -tangent[0];
  const leftLength = Math.sqrt(leftX * leftX + leftZ * leftZ);
  if (leftLength > 1e-6) {
    leftX /= leftLength;
    leftZ /= leftLength;
  } else {
    leftX = 1;
    leftZ = 0;
  }

  return {
    positionM: [
      nearest.positionM[0] + leftX * box.offsetM,
      nearest.positionM[1] + 0.54,
      nearest.positionM[2] + leftZ * box.offsetM,
    ],
    yawRad: Math.atan2(tangent[0], tangent[2]),
  };
}
