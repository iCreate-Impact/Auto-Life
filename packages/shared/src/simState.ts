/**
 * Versioned vehicle snapshot schema shared by physics, transport and render.
 * All figures are SI units.
 */

export const SIM_WHEEL_COUNT = 4;

export interface SimWheelState {
  spinRad: number;
  steerRad: number;
  suspensionCompressionM: number;
  contact: boolean;
}

export interface SimVehicleState {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  linearVelocity: [number, number, number];
  speedMs: number;
  /**
   * Right-handed yaw angular velocity around +Y, in rad/s. Positive yaw turns
   * +Z toward +X (visual left); a right turn is negative.
   */
  yawRateRadS: number;
  wheels: SimWheelState[];
}

export interface SimSnapshot extends SimVehicleState {
  tick: number;
  simTimeSeconds: number;
}

export interface TimedSimSnapshot extends SimSnapshot {
  /** Wall-clock publication time. Diagnostics only; never used by physics. */
  publishedAtEpochMs: number;
}

export function createWheelState(): SimWheelState {
  return {
    spinRad: 0,
    steerRad: 0,
    suspensionCompressionM: 0,
    contact: false,
  };
}

export function createSimSnapshot(): SimSnapshot {
  return {
    tick: 0,
    simTimeSeconds: 0,
    position: [0, 0, 0],
    quaternion: [0, 0, 0, 1],
    linearVelocity: [0, 0, 0],
    speedMs: 0,
    yawRateRadS: 0,
    wheels: Array.from({ length: SIM_WHEEL_COUNT }, createWheelState),
  };
}

export function createTimedSimSnapshot(): TimedSimSnapshot {
  return {
    ...createSimSnapshot(),
    publishedAtEpochMs: 0,
  };
}

export function copySimSnapshot(
  out: SimSnapshot,
  source: SimSnapshot,
): void {
  out.tick = source.tick;
  out.simTimeSeconds = source.simTimeSeconds;
  copySimVehicleState(out, source);
}

export function copyTimedSimSnapshot(
  out: TimedSimSnapshot,
  source: TimedSimSnapshot,
): void {
  copySimSnapshot(out, source);
  out.publishedAtEpochMs = source.publishedAtEpochMs;
}

export function copySimVehicleState(
  out: SimVehicleState,
  source: SimVehicleState,
): void {
  out.position[0] = source.position[0];
  out.position[1] = source.position[1];
  out.position[2] = source.position[2];

  out.quaternion[0] = source.quaternion[0];
  out.quaternion[1] = source.quaternion[1];
  out.quaternion[2] = source.quaternion[2];
  out.quaternion[3] = source.quaternion[3];

  out.linearVelocity[0] = source.linearVelocity[0];
  out.linearVelocity[1] = source.linearVelocity[1];
  out.linearVelocity[2] = source.linearVelocity[2];
  out.speedMs = source.speedMs;
  out.yawRateRadS = source.yawRateRadS;

  for (let i = 0; i < SIM_WHEEL_COUNT; i += 1) {
    const from = source.wheels[i];
    const to = out.wheels[i];
    if (!from || !to) {
      continue;
    }
    to.spinRad = from.spinRad;
    to.steerRad = from.steerRad;
    to.suspensionCompressionM = from.suspensionCompressionM;
    to.contact = from.contact;
  }
}

/**
 * Interpolates between two vehicle snapshots. The destination must not alias
 * either source. Quaternions take the shortest arc and are re-normalised.
 */
export function interpolateSimVehicleState(
  previous: SimVehicleState,
  latest: SimVehicleState,
  alpha: number,
  out: SimVehicleState,
): void {
  const t = Math.min(1, Math.max(0, alpha));

  out.position[0] = lerp(previous.position[0], latest.position[0], t);
  out.position[1] = lerp(previous.position[1], latest.position[1], t);
  out.position[2] = lerp(previous.position[2], latest.position[2], t);

  out.linearVelocity[0] = lerp(
    previous.linearVelocity[0],
    latest.linearVelocity[0],
    t,
  );
  out.linearVelocity[1] = lerp(
    previous.linearVelocity[1],
    latest.linearVelocity[1],
    t,
  );
  out.linearVelocity[2] = lerp(
    previous.linearVelocity[2],
    latest.linearVelocity[2],
    t,
  );
  out.speedMs = lerp(previous.speedMs, latest.speedMs, t);
  out.yawRateRadS = lerp(
    previous.yawRateRadS,
    latest.yawRateRadS,
    t,
  );

  let qx = latest.quaternion[0];
  let qy = latest.quaternion[1];
  let qz = latest.quaternion[2];
  let qw = latest.quaternion[3];
  const dot =
    previous.quaternion[0] * qx +
    previous.quaternion[1] * qy +
    previous.quaternion[2] * qz +
    previous.quaternion[3] * qw;
  if (dot < 0) {
    qx = -qx;
    qy = -qy;
    qz = -qz;
    qw = -qw;
  }

  qx = lerp(previous.quaternion[0], qx, t);
  qy = lerp(previous.quaternion[1], qy, t);
  qz = lerp(previous.quaternion[2], qz, t);
  qw = lerp(previous.quaternion[3], qw, t);
  const lengthSq = qx * qx + qy * qy + qz * qz + qw * qw;
  if (lengthSq > 1e-12) {
    const inverseLength = 1 / Math.sqrt(lengthSq);
    qx *= inverseLength;
    qy *= inverseLength;
    qz *= inverseLength;
    qw *= inverseLength;
  } else {
    qx = 0;
    qy = 0;
    qz = 0;
    qw = 1;
  }
  out.quaternion[0] = qx;
  out.quaternion[1] = qy;
  out.quaternion[2] = qz;
  out.quaternion[3] = qw;

  for (let i = 0; i < SIM_WHEEL_COUNT; i += 1) {
    const from = previous.wheels[i];
    const to = latest.wheels[i];
    const wheel = out.wheels[i];
    if (!from || !to || !wheel) {
      continue;
    }
    wheel.spinRad = lerp(from.spinRad, to.spinRad, t);
    wheel.steerRad = lerp(from.steerRad, to.steerRad, t);
    wheel.suspensionCompressionM = lerp(
      from.suspensionCompressionM,
      to.suspensionCompressionM,
      t,
    );
    wheel.contact = t < 0.5 ? from.contact : to.contact;
  }
}

function lerp(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}
