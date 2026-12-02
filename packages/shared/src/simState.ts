/**
 * Binary render-state channel shared by the simulation and render workers.
 *
 * A small ring of slots written at a fixed cadence. Each slot is guarded by a
 * sequence counter (seqlock) so the renderer never reads a half-written
 * snapshot. The writer is the only producer; readers are lock-free.
 *
 * Layout is little-endian and versioned. All figures are SI units.
 */

export const SIM_STATE_MAGIC = 0x53494d31;
export const SIM_STATE_VERSION = 1;
export const SIM_STATE_SLOT_COUNT = 4;
export const SIM_STATE_HEADER_BYTES = 32;
export const SIM_STATE_SLOT_BYTES = 136;
export const SIM_STATE_BUFFER_BYTES =
  SIM_STATE_HEADER_BYTES + SIM_STATE_SLOT_COUNT * SIM_STATE_SLOT_BYTES;
export const SIM_WHEEL_COUNT = 4;

const HEADER_WRITE_INDEX_U32 = 2;
const SLOT_SEQUENCE_OFFSET = 0;
const SLOT_TICK_OFFSET = 4;
const SLOT_SIM_TIME_OFFSET = 8;
const SLOT_PUBLISHED_AT_OFFSET = 16;
const SLOT_POSITION_OFFSET = 24;
const SLOT_QUATERNION_OFFSET = 36;
const SLOT_VELOCITY_OFFSET = 52;
const SLOT_SPEED_OFFSET = 64;
const SLOT_WHEEL_COUNT_OFFSET = 68;
const SLOT_WHEELS_OFFSET = 72;
const SLOT_WHEEL_BYTES = 16;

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

export function createSimRenderStateBuffer(): SharedArrayBuffer {
  const buffer = new SharedArrayBuffer(SIM_STATE_BUFFER_BYTES);
  const view = new DataView(buffer);
  view.setUint32(0, SIM_STATE_MAGIC, true);
  view.setUint32(4, SIM_STATE_VERSION, true);
  view.setUint32(8, 0, true);
  view.setUint32(12, SIM_STATE_SLOT_COUNT, true);
  return buffer;
}

export class SimRenderStateWriter {
  private readonly view: DataView;
  private readonly u32: Uint32Array;
  private writeIndex = 0;

  constructor(buffer: SharedArrayBuffer) {
    if (buffer.byteLength < SIM_STATE_BUFFER_BYTES) {
      throw new Error(
        `Render-state buffer is ${buffer.byteLength} bytes; expected ${SIM_STATE_BUFFER_BYTES}.`,
      );
    }
    this.view = new DataView(buffer);
    this.u32 = new Uint32Array(buffer);
    this.writeIndex = Atomics.load(this.u32, HEADER_WRITE_INDEX_U32);
  }

  /** Publishes one snapshot and returns the completed slot sequence. */
  write(snapshot: SimSnapshot, publishedAtEpochMs: number): number {
    const index =
      (this.writeIndex + 1) % SIM_STATE_SLOT_COUNT;
    const base =
      SIM_STATE_HEADER_BYTES + index * SIM_STATE_SLOT_BYTES;
    const sequenceIndex = base / 4;

    const sequence = Atomics.load(this.u32, sequenceIndex) + 1;
    Atomics.store(this.u32, sequenceIndex, sequence);
    this.writeSlot(base, snapshot, publishedAtEpochMs);
    Atomics.store(this.u32, sequenceIndex, sequence + 1);
    Atomics.store(this.u32, HEADER_WRITE_INDEX_U32, index);

    this.writeIndex = index;
    return sequence + 1;
  }

  private writeSlot(
    base: number,
    snapshot: SimSnapshot,
    publishedAtEpochMs: number,
  ): void {
    const view = this.view;
    view.setUint32(base + SLOT_TICK_OFFSET, snapshot.tick, true);
    view.setFloat64(base + SLOT_SIM_TIME_OFFSET, snapshot.simTimeSeconds, true);
    view.setFloat64(
      base + SLOT_PUBLISHED_AT_OFFSET,
      publishedAtEpochMs,
      true,
    );

    view.setFloat32(
      base + SLOT_POSITION_OFFSET,
      snapshot.position[0],
      true,
    );
    view.setFloat32(
      base + SLOT_POSITION_OFFSET + 4,
      snapshot.position[1],
      true,
    );
    view.setFloat32(
      base + SLOT_POSITION_OFFSET + 8,
      snapshot.position[2],
      true,
    );

    view.setFloat32(
      base + SLOT_QUATERNION_OFFSET,
      snapshot.quaternion[0],
      true,
    );
    view.setFloat32(
      base + SLOT_QUATERNION_OFFSET + 4,
      snapshot.quaternion[1],
      true,
    );
    view.setFloat32(
      base + SLOT_QUATERNION_OFFSET + 8,
      snapshot.quaternion[2],
      true,
    );
    view.setFloat32(
      base + SLOT_QUATERNION_OFFSET + 12,
      snapshot.quaternion[3],
      true,
    );

    view.setFloat32(
      base + SLOT_VELOCITY_OFFSET,
      snapshot.linearVelocity[0],
      true,
    );
    view.setFloat32(
      base + SLOT_VELOCITY_OFFSET + 4,
      snapshot.linearVelocity[1],
      true,
    );
    view.setFloat32(
      base + SLOT_VELOCITY_OFFSET + 8,
      snapshot.linearVelocity[2],
      true,
    );
    view.setFloat32(base + SLOT_SPEED_OFFSET, snapshot.speedMs, true);

    const wheelCount = Math.min(snapshot.wheels.length, SIM_WHEEL_COUNT);
    view.setUint32(base + SLOT_WHEEL_COUNT_OFFSET, wheelCount, true);
    for (let i = 0; i < SIM_WHEEL_COUNT; i += 1) {
      const wheelBase =
        base + SLOT_WHEELS_OFFSET + i * SLOT_WHEEL_BYTES;
      const wheel = snapshot.wheels[i];
      if (!wheel) {
        view.setFloat32(wheelBase, 0, true);
        view.setFloat32(wheelBase + 4, 0, true);
        view.setFloat32(wheelBase + 8, 0, true);
        view.setUint32(wheelBase + 12, 0, true);
        continue;
      }
      view.setFloat32(wheelBase, wheel.spinRad, true);
      view.setFloat32(wheelBase + 4, wheel.steerRad, true);
      view.setFloat32(
        wheelBase + 8,
        wheel.suspensionCompressionM,
        true,
      );
      view.setUint32(wheelBase + 12, wheel.contact ? 1 : 0, true);
    }
  }
}

export class SimRenderStateReader {
  private readonly view: DataView;
  private readonly u32: Uint32Array;
  private readonly valid: boolean;

  constructor(buffer: SharedArrayBuffer) {
    this.valid = buffer.byteLength >= SIM_STATE_BUFFER_BYTES;
    this.view = new DataView(buffer);
    this.u32 = new Uint32Array(buffer);
    if (this.valid) {
      const magic = this.view.getUint32(0, true);
      const version = this.view.getUint32(4, true);
      const slotCount = this.view.getUint32(12, true);
      if (
        magic !== SIM_STATE_MAGIC ||
        version !== SIM_STATE_VERSION ||
        slotCount !== SIM_STATE_SLOT_COUNT
      ) {
        this.valid = false;
      }
    }
  }

  /**
   * Copies the most recently completed snapshot into `out`. Returns false when
   * no completed slot exists yet or the writer is mid-publish.
   */
  read(out: TimedSimSnapshot): boolean {
    if (!this.valid) {
      return false;
    }

    const index = Atomics.load(this.u32, HEADER_WRITE_INDEX_U32);
    if (index >= SIM_STATE_SLOT_COUNT) {
      return false;
    }

    const base =
      SIM_STATE_HEADER_BYTES + index * SIM_STATE_SLOT_BYTES;
    const sequenceIndex = base / 4;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const sequence = Atomics.load(this.u32, sequenceIndex);
      if (sequence < 2 || (sequence & 1) !== 0) {
        continue;
      }

      this.readSlot(base, out);
      if (Atomics.load(this.u32, sequenceIndex) === sequence) {
        return true;
      }
    }

    return false;
  }

  private readSlot(base: number, out: TimedSimSnapshot): void {
    const view = this.view;
    out.tick = view.getUint32(base + SLOT_TICK_OFFSET, true);
    out.simTimeSeconds = view.getFloat64(
      base + SLOT_SIM_TIME_OFFSET,
      true,
    );
    out.publishedAtEpochMs = view.getFloat64(
      base + SLOT_PUBLISHED_AT_OFFSET,
      true,
    );

    out.position[0] = view.getFloat32(base + SLOT_POSITION_OFFSET, true);
    out.position[1] = view.getFloat32(
      base + SLOT_POSITION_OFFSET + 4,
      true,
    );
    out.position[2] = view.getFloat32(
      base + SLOT_POSITION_OFFSET + 8,
      true,
    );

    out.quaternion[0] = view.getFloat32(
      base + SLOT_QUATERNION_OFFSET,
      true,
    );
    out.quaternion[1] = view.getFloat32(
      base + SLOT_QUATERNION_OFFSET + 4,
      true,
    );
    out.quaternion[2] = view.getFloat32(
      base + SLOT_QUATERNION_OFFSET + 8,
      true,
    );
    out.quaternion[3] = view.getFloat32(
      base + SLOT_QUATERNION_OFFSET + 12,
      true,
    );

    out.linearVelocity[0] = view.getFloat32(
      base + SLOT_VELOCITY_OFFSET,
      true,
    );
    out.linearVelocity[1] = view.getFloat32(
      base + SLOT_VELOCITY_OFFSET + 4,
      true,
    );
    out.linearVelocity[2] = view.getFloat32(
      base + SLOT_VELOCITY_OFFSET + 8,
      true,
    );
    out.speedMs = view.getFloat32(base + SLOT_SPEED_OFFSET, true);

    const wheelCount = Math.min(
      view.getUint32(base + SLOT_WHEEL_COUNT_OFFSET, true),
      SIM_WHEEL_COUNT,
    );
    for (let i = 0; i < SIM_WHEEL_COUNT; i += 1) {
      const wheel = out.wheels[i];
      if (!wheel) {
        continue;
      }
      if (i >= wheelCount) {
        wheel.spinRad = 0;
        wheel.steerRad = 0;
        wheel.suspensionCompressionM = 0;
        wheel.contact = false;
        continue;
      }
      const wheelBase =
        base + SLOT_WHEELS_OFFSET + i * SLOT_WHEEL_BYTES;
      wheel.spinRad = view.getFloat32(wheelBase, true);
      wheel.steerRad = view.getFloat32(wheelBase + 4, true);
      wheel.suspensionCompressionM = view.getFloat32(
        wheelBase + 8,
        true,
      );
      wheel.contact = view.getUint32(wheelBase + 12, true) !== 0;
    }
  }
}

function lerp(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}
