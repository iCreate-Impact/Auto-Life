import type { TrackSurfaceKind } from "@auto-life/shared";

/**
 * Surface multipliers. They scale the Pacejka forces; they are not a second
 * friction-coefficient table. Asphalt is the reference (1.0).
 */
export const SURFACE_GRIP_SCALE: Readonly<
  Record<TrackSurfaceKind, number>
> = Object.freeze({
  asphalt: 1,
  wetAsphalt: 0.72,
  concrete: 0.92,
  kerb: 0.9,
  grass: 0.52,
  dirt: 0.5,
  gravel: 0.42,
});

/** Extra rolling resistance relative to the tire's asphalt coefficient. */
export const SURFACE_ROLLING_RESISTANCE_SCALE: Readonly<
  Record<TrackSurfaceKind, number>
> = Object.freeze({
  asphalt: 1,
  wetAsphalt: 1.15,
  concrete: 1.05,
  kerb: 1.2,
  grass: 5,
  dirt: 6,
  gravel: 8,
});

export function surfaceGripScale(surface: TrackSurfaceKind): number {
  return SURFACE_GRIP_SCALE[surface];
}

export function surfaceRollingResistanceScale(
  surface: TrackSurfaceKind,
): number {
  return SURFACE_ROLLING_RESISTANCE_SCALE[surface];
}
