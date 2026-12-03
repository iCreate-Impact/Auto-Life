/**
 * Pure input-shaping helpers used by the main-thread control adapter.
 *
 * These functions only change the normalized InputFrame. They never modify the
 * vehicle simulation, so replays and server validation still receive exactly
 * the inputs the driver produced after assist shaping.
 */

export interface SteeringAssistConfig {
  /** Speed where steering reduction starts, in m/s. */
  speedFalloffStartMs: number;
  /** Speed where steering reduction reaches its minimum. */
  speedFalloffEndMs: number;
  /** Steering scale at and above speedFalloffEndMs. */
  minSteerScale: number;
  /** Yaw rate below which counter-steer never engages, in rad/s. */
  counterSteerBaseYawRateRadS: number;
  /** Additional yaw-rate threshold per m/s of speed. */
  counterSteerYawRatePerSpeed: number;
  /** Counter-steer added per rad/s above the threshold. */
  counterSteerGain: number;
  /** Maximum counter-steer contribution, in normalized steering units. */
  counterSteerMax: number;
}

export const DEFAULT_STEERING_ASSIST: SteeringAssistConfig = Object.freeze({
  speedFalloffStartMs: 6,
  speedFalloffEndMs: 55,
  minSteerScale: 0.45,
  counterSteerBaseYawRateRadS: 0.6,
  counterSteerYawRatePerSpeed: 0.02,
  counterSteerGain: 0.28,
  counterSteerMax: 0.22,
});

/**
 * Scales steering authority down with speed. The raw driver input stays
 * untouched; only the frame sent to the simulation is reduced.
 */
export function speedSensitiveSteerScale(
  speedMs: number,
  config: SteeringAssistConfig = DEFAULT_STEERING_ASSIST,
): number {
  const speed = Math.max(0, Number.isFinite(speedMs) ? speedMs : 0);
  const span = Math.max(
    config.speedFalloffEndMs - config.speedFalloffStartMs,
    1e-6,
  );
  const t = clamp(
    (speed - config.speedFalloffStartMs) / span,
    0,
    1,
  );
  const eased = t * t * (3 - 2 * t);
  return 1 + (config.minSteerScale - 1) * eased;
}

/**
 * Applies speed-sensitive steering and a light counter-steer when the car is
 * rotating faster than the steering command alone should produce. The driver
 * already counter-steering is left alone.
 *
 * Steering is +1 right while right-handed yaw is negative for a right turn, so
 * a product above zero means the driver is already steering against the yaw.
 */
export function applySteeringAssists(
  steer: number,
  speedMs: number,
  yawRateRadS: number,
  config: SteeringAssistConfig = DEFAULT_STEERING_ASSIST,
): number {
  const scale = speedSensitiveSteerScale(speedMs, config);
  const scaled = clamp(steer * scale, -1, 1);
  const yawRate = Number.isFinite(yawRateRadS) ? yawRateRadS : 0;
  const speed = Math.max(0, Number.isFinite(speedMs) ? speedMs : 0);

  const threshold =
    config.counterSteerBaseYawRateRadS +
    speed * config.counterSteerYawRatePerSpeed;
  const yawMagnitude = Math.abs(yawRate);
  if (yawMagnitude <= threshold) {
    return scaled;
  }

  // If the driver is already steering against the rotation, do not add more.
  if (scaled * yawRate > 0) {
    return scaled;
  }

  const excess = yawMagnitude - threshold;
  const counterSteer = Math.min(
    config.counterSteerMax,
    excess * config.counterSteerGain,
  );
  return clamp(scaled + Math.sign(yawRate) * counterSteer, -1, 1);
}

/** Rescales an axis so the deadzone edge maps to zero and the end to one. */
export function applyDeadzone(value: number, deadzone: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const zone = clamp(deadzone, 0, 0.95);
  const magnitude = Math.abs(value);
  if (magnitude <= zone) {
    return 0;
  }
  const scaled = (magnitude - zone) / (1 - zone);
  return Math.sign(value) * clamp(scaled, 0, 1);
}

/** Symmetric response curve. Exponents above 1 soften the centre. */
export function applyResponseCurve(value: number, exponent: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = clamp(value, -1, 1);
  return Math.sign(clamped) * Math.pow(Math.abs(clamped), Math.max(exponent, 1e-6));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
