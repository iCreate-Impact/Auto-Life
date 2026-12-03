import { applyDeadzone, applyResponseCurve } from "@auto-life/shared";

export interface GamepadTargets {
  connected: boolean;
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
}

const STEER_AXIS = 0;
const HANDBRAKE_BUTTON = 0;
const SHIFT_DOWN_BUTTON = 4;
const SHIFT_UP_BUTTON = 5;
const BRAKE_TRIGGER_BUTTON = 6;
const THROTTLE_TRIGGER_BUTTON = 7;

const STEER_DEADZONE = 0.12;
const STEER_RESPONSE = 1.5;
const TRIGGER_DEADZONE = 0.04;
const TRIGGER_RESPONSE = 1.15;

const NEUTRAL_TARGETS: GamepadTargets = Object.freeze({
  connected: false,
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  shiftUp: false,
  shiftDown: false,
});

/**
 * Polls the first connected standard-mapping gamepad. Reads only, so it works
 * with the browser's Gamepad API without a permission prompt.
 */
export class GamepadReader {
  private previousShiftUp = false;
  private previousShiftDown = false;
  private connected = false;
  private readonly targets: GamepadTargets = { ...NEUTRAL_TARGETS };

  /** Reuses one result object; callers must not retain it across frames. */
  poll(): GamepadTargets {
    const pad = findStandardGamepad();
    if (!pad) {
      if (this.connected) {
        console.info("[auto-life] gamepad disconnected");
      }
      this.connected = false;
      this.previousShiftUp = false;
      this.previousShiftDown = false;
      return resetTargets(this.targets);
    }

    if (!this.connected) {
      this.connected = true;
      console.info("[auto-life] gamepad connected", {
        id: pad.id,
        mapping: pad.mapping,
      });
    }

    const steerAxis = pad.axes[STEER_AXIS] ?? 0;
    const steer = applyResponseCurve(
      applyDeadzone(steerAxis, STEER_DEADZONE),
      STEER_RESPONSE,
    );
    const throttle = applyResponseCurve(
      applyDeadzone(buttonValue(pad, THROTTLE_TRIGGER_BUTTON), TRIGGER_DEADZONE),
      TRIGGER_RESPONSE,
    );
    const brake = applyResponseCurve(
      applyDeadzone(buttonValue(pad, BRAKE_TRIGGER_BUTTON), TRIGGER_DEADZONE),
      TRIGGER_RESPONSE,
    );

    const shiftUpPressed = buttonPressed(pad, SHIFT_UP_BUTTON);
    const shiftDownPressed = buttonPressed(pad, SHIFT_DOWN_BUTTON);
    const shiftUp = shiftUpPressed && !this.previousShiftUp;
    const shiftDown = shiftDownPressed && !this.previousShiftDown;
    this.previousShiftUp = shiftUpPressed;
    this.previousShiftDown = shiftDownPressed;

    this.targets.connected = true;
    this.targets.steer = steer;
    this.targets.throttle = throttle;
    this.targets.brake = brake;
    this.targets.handbrake = buttonPressed(pad, HANDBRAKE_BUTTON);
    this.targets.shiftUp = shiftUp;
    this.targets.shiftDown = shiftDown;
    return this.targets;
  }
}

function findStandardGamepad(): Gamepad | null {
  if (typeof navigator === "undefined" || !navigator.getGamepads) {
    return null;
  }
  let fallback: Gamepad | null = null;
  for (const pad of navigator.getGamepads()) {
    if (!pad?.connected) {
      continue;
    }
    if (pad.mapping === "standard") {
      return pad;
    }
    fallback ??= pad;
  }
  return fallback;
}

function buttonPressed(pad: Gamepad, index: number): boolean {
  return pad.buttons[index]?.pressed === true;
}

function buttonValue(pad: Gamepad, index: number): number {
  return pad.buttons[index]?.value ?? 0;
}

function resetTargets(targets: GamepadTargets): GamepadTargets {
  targets.connected = false;
  targets.steer = 0;
  targets.throttle = 0;
  targets.brake = 0;
  targets.handbrake = false;
  targets.shiftUp = false;
  targets.shiftDown = false;
  return targets;
}
