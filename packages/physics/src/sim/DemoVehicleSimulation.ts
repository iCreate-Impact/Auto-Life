import {
  CAR_SPAWN,
  SIM_DT_SECONDS,
  type SimSnapshot,
} from "@auto-life/shared";

import { atan, cos, sin } from "../math/trig";
import type { Simulation } from "./types";

const DEMO_TARGET_SPEED_MS = 20;
const DEMO_ACCELERATION_MS2 = 6;
const DEMO_PATH_RADIUS_M = 100;
const DEMO_WHEEL_RADIUS_M = 0.32;
const DEMO_WHEELBASE_M = 2.55;
const DEMO_STATIC_COMPRESSION_M = 0.08;
const CG_HEIGHT_M = CAR_SPAWN.positionM[1];

/**
 * PLACEHOLDER until chunk 4 installs the Rapier vehicle.
 *
 * A deterministic kinematic loop that exercises the fixed-step runner, the
 * render-state channel, camera follow, wheel spin and interpolation. The car
 * pulls a 100 m radius right-hand circle from the spawn point, clear of every
 * static obstacle. No wall clock, randomness or browser APIs are used.
 */
export class DemoVehicleSimulation implements Simulation {
  tick = 0;
  simTimeSeconds = 0;

  private speedMs = 0;
  private yawRad = CAR_SPAWN.yawRad;
  private readonly position: [number, number, number] = [
    CAR_SPAWN.positionM[0],
    CG_HEIGHT_M,
    CAR_SPAWN.positionM[2],
  ];
  private wheelSpinRad = 0;

  step(): void {
    this.tick += 1;

    const previousSpeedMs = this.speedMs;
    this.speedMs = Math.min(
      DEMO_TARGET_SPEED_MS,
      this.speedMs + DEMO_ACCELERATION_MS2 * SIM_DT_SECONDS,
    );
    const distanceM =
      ((previousSpeedMs + this.speedMs) * 0.5) * SIM_DT_SECONDS;

    this.yawRad += distanceM / DEMO_PATH_RADIUS_M;
    this.position[0] += sin(this.yawRad) * distanceM;
    this.position[2] += cos(this.yawRad) * distanceM;
    this.wheelSpinRad += distanceM / DEMO_WHEEL_RADIUS_M;

    this.simTimeSeconds = this.tick * SIM_DT_SECONDS;
  }

  writeSnapshot(out: SimSnapshot): void {
    out.tick = this.tick;
    out.simTimeSeconds = this.simTimeSeconds;

    out.position[0] = this.position[0];
    out.position[1] = this.position[1];
    out.position[2] = this.position[2];

    const halfYaw = this.yawRad * 0.5;
    out.quaternion[0] = 0;
    out.quaternion[1] = sin(halfYaw);
    out.quaternion[2] = 0;
    out.quaternion[3] = cos(halfYaw);

    out.linearVelocity[0] = sin(this.yawRad) * this.speedMs;
    out.linearVelocity[1] = 0;
    out.linearVelocity[2] = cos(this.yawRad) * this.speedMs;
    out.speedMs = this.speedMs;
    out.yawRateRadS = this.speedMs / DEMO_PATH_RADIUS_M;

    const steerRad = atan(DEMO_WHEELBASE_M / DEMO_PATH_RADIUS_M);
    for (let i = 0; i < out.wheels.length; i += 1) {
      const wheel = out.wheels[i];
      if (!wheel) {
        continue;
      }
      wheel.spinRad = this.wheelSpinRad;
      wheel.steerRad = i < 2 ? steerRad : 0;
      wheel.suspensionCompressionM = DEMO_STATIC_COMPRESSION_M;
      wheel.contact = true;
    }
  }
}
