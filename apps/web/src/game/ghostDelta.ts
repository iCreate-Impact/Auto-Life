import type { GhostPoseTrack } from "@auto-life/shared";

/**
 * Approximate live delta by finding the ghost pose nearest the player's
 * current XZ position. This is a visual aid, not a timing authority; the lap
 * summary remains the deterministic result.
 */
export function ghostDeltaAtPosition(
  track: GhostPoseTrack,
  position: readonly [number, number, number],
  currentLapTimeSeconds: number,
): number | null {
  if (track.sampleCount === 0) {
    return null;
  }
  const columns = track.columns;
  let bestIndex = 0;
  let bestDistanceSq = Number.POSITIVE_INFINITY;
  for (let index = 0; index < track.sampleCount; index += 1) {
    const dx = (columns.positionX[index] ?? 0) - position[0];
    const dz = (columns.positionZ[index] ?? 0) - position[2];
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq < bestDistanceSq) {
      bestDistanceSq = distanceSq;
      bestIndex = index;
    }
  }
  if (bestDistanceSq > 45 * 45) {
    return null;
  }
  return currentLapTimeSeconds - (columns.tSeconds[bestIndex] ?? 0);
}
