import {
  applySteeringAssists,
  createTimedSimSnapshot,
  type GearboxMode,
  type InputFrame,
  type TimedSimSnapshot,
} from "@auto-life/shared";

import {
  GamepadReader,
  type GamepadTargets,
} from "./GamepadReader";

type InputSink = (input: Partial<InputFrame>) => void;

export interface SimInputControllerOptions {
  sink: InputSink;
  readSnapshot?: (out: TimedSimSnapshot) => boolean;
  assistsEnabled?: boolean;
  onAssistsChanged?: (enabled: boolean) => void;
}

export interface SimInputDebugState {
  assistsEnabled: boolean;
  gamepadConnected: boolean;
  gearboxMode: GearboxMode;
  driverSteer: number;
  steer: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
  speedMs: number;
  yawRateRadS: number;
}

const THROTTLE_UP_PER_SECOND = 4;
const THROTTLE_DOWN_PER_SECOND = 8;
const BRAKE_UP_PER_SECOND = 6;
const BRAKE_DOWN_PER_SECOND = 10;
const STEER_UP_PER_SECOND = 2.2;
const STEER_RETURN_PER_SECOND = 5;
const GAMEPAD_STEER_PER_SECOND = 10;
const GAMEPAD_STEER_ACTIVE_THRESHOLD = 0.015;

/**
 * Keyboard and gamepad adapter. It runs on the main thread; the simulation only
 * sees normalized frames. Assists shape those frames here, never in physics.
 */
export class SimInputController {
  private readonly sink: InputSink;
  private readonly readSnapshot:
    | ((out: TimedSimSnapshot) => boolean)
    | undefined;
  private readonly onAssistsChanged:
    | ((enabled: boolean) => void)
    | undefined;
  private readonly gamepad = new GamepadReader();
  private readonly motionSnapshot = createTimedSimSnapshot();
  private readonly pressed = new Set<string>();
  private keyboardThrottle = 0;
  private keyboardBrake = 0;
  private steer = 0;
  private throttle = 0;
  private brake = 0;
  private handbrake = false;
  private shiftUp = false;
  private shiftDown = false;
  private gearboxMode: GearboxMode = "auto";
  private assistsEnabled: boolean;
  private gamepadConnected = false;
  private speedMs = 0;
  private yawRateRadS = 0;
  private frameHandle: number | null = null;
  private lastTimeMs = 0;
  private running = false;

  constructor(options: SimInputControllerOptions) {
    this.sink = options.sink;
    this.readSnapshot = options.readSnapshot;
    this.onAssistsChanged = options.onAssistsChanged;
    this.assistsEnabled = options.assistsEnabled ?? true;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    this.lastTimeMs = window.performance.now();
    this.frameHandle = window.requestAnimationFrame(this.tick);
  }

  dispose(): void {
    this.running = false;
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    if (this.frameHandle !== null) {
      window.cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
  }

  setAssistsEnabled(enabled: boolean): void {
    if (this.assistsEnabled === enabled) {
      return;
    }
    this.assistsEnabled = enabled;
    this.onAssistsChanged?.(enabled);
  }

  getDebugState(): SimInputDebugState {
    return {
      assistsEnabled: this.assistsEnabled,
      gamepadConnected: this.gamepadConnected,
      gearboxMode: this.gearboxMode,
      driverSteer: this.steer,
      steer: this.shapedSteer(),
      throttle: this.throttle,
      brake: this.brake,
      handbrake: this.handbrake,
      speedMs: this.speedMs,
      yawRateRadS: this.yawRateRadS,
    };
  }

  getInput(): InputFrame {
    return {
      sequence: 0,
      steer: this.shapedSteer(),
      throttle: this.throttle,
      brake: this.brake,
      handbrake: this.handbrake,
      clutch: 0,
      shiftUp: false,
      shiftDown: false,
      gearboxMode: this.gearboxMode,
    };
  }

  private readonly tick = (nowMs: number): void => {
    if (!this.running) {
      return;
    }
    const dtSeconds = Math.min(
      0.1,
      Math.max(0, (nowMs - this.lastTimeMs) / 1000),
    );
    this.lastTimeMs = nowMs;

    const gamepad = this.gamepad.poll();
    this.gamepadConnected = gamepad.connected;
    this.updateKeyboard(dtSeconds, gamepad);
    this.readVehicleMotion();

    this.throttle = Math.max(this.keyboardThrottle, gamepad.throttle);
    this.brake = Math.max(this.keyboardBrake, gamepad.brake);
    this.handbrake = this.isPressed("Space") || gamepad.handbrake;

    const shiftUp = this.shiftUp || gamepad.shiftUp;
    const shiftDown = this.shiftDown || gamepad.shiftDown;
    this.sink({
      steer: this.shapedSteer(),
      throttle: this.throttle,
      brake: this.brake,
      handbrake: this.handbrake,
      clutch: 0,
      shiftUp,
      shiftDown,
      gearboxMode: this.gearboxMode,
    });
    this.shiftUp = false;
    this.shiftDown = false;

    this.frameHandle = window.requestAnimationFrame(this.tick);
  };

  private updateKeyboard(
    dtSeconds: number,
    gamepad: GamepadTargets,
  ): void {
    const throttleTarget = this.isPressed("KeyW", "ArrowUp") ? 1 : 0;
    const brakeTarget = this.isPressed("KeyS", "ArrowDown") ? 1 : 0;
    this.keyboardThrottle = approach(
      this.keyboardThrottle,
      throttleTarget,
      throttleTarget > this.keyboardThrottle
        ? THROTTLE_UP_PER_SECOND
        : THROTTLE_DOWN_PER_SECOND,
      dtSeconds,
    );
    this.keyboardBrake = approach(
      this.keyboardBrake,
      brakeTarget,
      brakeTarget > this.keyboardBrake
        ? BRAKE_UP_PER_SECOND
        : BRAKE_DOWN_PER_SECOND,
      dtSeconds,
    );

    const keyboardSteer =
      (this.isPressed("KeyD", "ArrowRight") ? 1 : 0) -
      (this.isPressed("KeyA", "ArrowLeft") ? 1 : 0);
    const gamepadActive =
      Math.abs(gamepad.steer) > GAMEPAD_STEER_ACTIVE_THRESHOLD;
    const steerTarget = gamepadActive ? gamepad.steer : keyboardSteer;
    this.steer = approach(
      this.steer,
      steerTarget,
      gamepadActive ? GAMEPAD_STEER_PER_SECOND : steerTarget === 0
        ? STEER_RETURN_PER_SECOND
        : STEER_UP_PER_SECOND,
      dtSeconds,
    );
  }

  private readVehicleMotion(): void {
    if (!this.readSnapshot?.(this.motionSnapshot)) {
      return;
    }
    this.speedMs = this.motionSnapshot.speedMs;
    this.yawRateRadS = this.motionSnapshot.yawRateRadS;
  }

  private shapedSteer(): number {
    return this.assistsEnabled
      ? applySteeringAssists(this.steer, this.speedMs, this.yawRateRadS)
      : this.steer;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === "F4" || event.code === "KeyF4") {
      event.preventDefault();
      if (!event.repeat) {
        this.setAssistsEnabled(!this.assistsEnabled);
      }
      return;
    }
    if (!isGameKey(event.code)) {
      return;
    }
    if (event.code === "Space" || event.code.startsWith("Arrow")) {
      event.preventDefault();
    }
    if (event.repeat) {
      return;
    }
    if (event.code === "KeyM") {
      this.gearboxMode =
        this.gearboxMode === "auto" ? "manual" : "auto";
      return;
    }
    this.pressed.add(event.code);
    if (event.code === "KeyE") {
      this.shiftUp = true;
    } else if (event.code === "KeyQ") {
      this.shiftDown = true;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.pressed.clear();
    this.keyboardThrottle = 0;
    this.keyboardBrake = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
  };

  private isPressed(...codes: string[]): boolean {
    return codes.some((code) => this.pressed.has(code));
  }
}

function approach(
  current: number,
  target: number,
  ratePerSecond: number,
  dtSeconds: number,
): number {
  const maxDelta = ratePerSecond * dtSeconds;
  return Math.min(
    Math.max(target, current - maxDelta),
    current + maxDelta,
  );
}

function isGameKey(code: string): boolean {
  return (
    code === "KeyW" ||
    code === "KeyA" ||
    code === "KeyS" ||
    code === "KeyD" ||
    code === "KeyE" ||
    code === "KeyQ" ||
    code === "KeyM" ||
    code === "Space" ||
    code.startsWith("Arrow")
  );
}
