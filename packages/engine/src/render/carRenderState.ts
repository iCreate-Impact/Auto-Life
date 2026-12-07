import { CAR_SPAWN, SIM_WHEEL_COUNT } from "@auto-life/shared";

import type { CarRenderState, WheelRenderState } from "./types";

const INITIAL_COMPRESSION_M = 0.08;

export function createCarRenderState(): CarRenderState {
  const halfYaw = CAR_SPAWN.yawRad * 0.5;
  return {
    simTimeSeconds: 0,
    position: [
      CAR_SPAWN.positionM[0],
      CAR_SPAWN.positionM[1],
      CAR_SPAWN.positionM[2],
    ],
    quaternion: [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)],
    linearVelocity: [0, 0, 0],
    speedMs: 0,
    yawRateRadS: 0,
    wheels: Array.from(
      { length: SIM_WHEEL_COUNT },
      createWheelRenderState,
    ),
  };
}

function createWheelRenderState(): WheelRenderState {
  return {
    spinRad: 0,
    steerRad: 0,
    suspensionCompressionM: INITIAL_COMPRESSION_M,
    contact: true,
  };
}
