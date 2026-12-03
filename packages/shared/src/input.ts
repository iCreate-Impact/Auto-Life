export type GearboxMode = "auto" | "manual";

/**
 * One normalized control frame. The sequence number increases monotonically so
 * the simulation can consume one-shot edges (shifts) exactly once.
 *
 * Steering is driver-relative: -1 is full left and +1 is full right. The
 * simulation uses a right-handed world (+X left, +Y up, +Z forward), so a
 * positive steering input produces a negative yaw rotation about +Y.
 */
export interface InputFrame {
  readonly sequence: number;
  /** -1 full left, 0 center, +1 full right. */
  readonly steer: number;
  readonly throttle: number;
  readonly brake: number;
  readonly handbrake: boolean;
  readonly clutch: number;
  readonly shiftUp: boolean;
  readonly shiftDown: boolean;
  readonly gearboxMode: GearboxMode;
}

export const NEUTRAL_INPUT: InputFrame = Object.freeze({
  sequence: 0,
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  clutch: 0,
  shiftUp: false,
  shiftDown: false,
  gearboxMode: "auto",
});

export function sanitizeInputFrame(
  input: Partial<InputFrame>,
  sequence: number,
): InputFrame {
  return {
    sequence,
    steer: clamp(input.steer ?? 0, -1, 1),
    throttle: clamp(input.throttle ?? 0, 0, 1),
    brake: clamp(input.brake ?? 0, 0, 1),
    handbrake: input.handbrake === true,
    clutch: clamp(input.clutch ?? 0, 0, 1),
    shiftUp: input.shiftUp === true,
    shiftDown: input.shiftDown === true,
    gearboxMode: input.gearboxMode === "manual" ? "manual" : "auto",
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(max, Math.max(min, value));
}
