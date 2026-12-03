import type { SuspensionDefinition } from "@auto-life/shared";

export interface SuspensionForceInput {
  readonly compressionM: number;
  /** Positive when the suspension is compressing. */
  readonly compressionVelocityMs: number;
  readonly springRateNPerM: number;
  readonly bumpStopTravelM: number;
  readonly bumpStopRateNPerM: number;
  readonly damperCompressionNsPerM: number;
  readonly damperReboundNsPerM: number;
}

/** Compression implied by a suspension ray that hits at `rayDistanceM`. */
export function compressionFromRayDistance(
  restLengthM: number,
  wheelRadiusM: number,
  rayDistanceM: number,
  maxCompressionM: number,
): number {
  return Math.min(
    maxCompressionM,
    Math.max(0, restLengthM + wheelRadiusM - rayDistanceM),
  );
}

/**
 * Total force along the contact normal. A raycast suspension can push but not
 * pull, so the result is clamped at zero. Bump-stop force only appears after
 * the bump-stop travel is exceeded.
 */
export function suspensionForceN(input: SuspensionForceInput): number {
  const compression = Math.max(0, input.compressionM);
  let force = input.springRateNPerM * compression;

  if (compression > input.bumpStopTravelM) {
    force +=
      input.bumpStopRateNPerM *
      (compression - input.bumpStopTravelM);
  }

  const damperRate =
    input.compressionVelocityMs >= 0
      ? input.damperCompressionNsPerM
      : input.damperReboundNsPerM;
  force += damperRate * input.compressionVelocityMs;

  return Number.isFinite(force) ? Math.max(0, force) : 0;
}

export function suspensionForceFromDefinition(
  definition: SuspensionDefinition,
  compressionM: number,
  compressionVelocityMs: number,
): number {
  return suspensionForceN({
    compressionM,
    compressionVelocityMs,
    springRateNPerM: definition.springRateNPerM,
    bumpStopTravelM: definition.bumpStopTravelM,
    bumpStopRateNPerM: definition.bumpStopRateNPerM,
    damperCompressionNsPerM: definition.damperCompressionNsPerM,
    damperReboundNsPerM: definition.damperReboundNsPerM,
  });
}
