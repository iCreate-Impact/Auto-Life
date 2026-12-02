import type {
  CarRenderState,
  CarRenderStateSource,
  WheelRenderState,
} from "./types";

const PREVIEW_RADIUS_M = 18;
const PREVIEW_ANGULAR_SPEED_RAD_S = 0.52;
const PREVIEW_CG_HEIGHT_M = 0.47;
const PREVIEW_WHEEL_RADIUS_M = 0.32;
const PREVIEW_WHEELBASE_M = 2.55;
const PREVIEW_STATIC_COMPRESSION_M = 0.08;

/**
 * PREVIEW ONLY: a deterministic orbit used to exercise the renderer before
 * the simulation worker exists. Chunk 3 replaces this state source with the
 * interpolated simulation snapshot.
 */
export class PreviewCarStateSource implements CarRenderStateSource {
  private readonly radiusM: number;
  private readonly angularSpeedRadS: number;

  constructor(
    radiusM = PREVIEW_RADIUS_M,
    angularSpeedRadS = PREVIEW_ANGULAR_SPEED_RAD_S,
  ) {
    this.radiusM = radiusM;
    this.angularSpeedRadS = angularSpeedRadS;
  }

  sample(elapsedSeconds: number, out: CarRenderState): void {
    const angle = elapsedSeconds * this.angularSpeedRadS;
    const speedMs = this.radiusM * this.angularSpeedRadS;
    const yaw = -angle;

    out.position[0] = Math.cos(angle) * this.radiusM;
    out.position[1] = PREVIEW_CG_HEIGHT_M;
    out.position[2] = Math.sin(angle) * this.radiusM;

    out.quaternion[0] = 0;
    out.quaternion[1] = Math.sin(yaw * 0.5);
    out.quaternion[2] = 0;
    out.quaternion[3] = Math.cos(yaw * 0.5);

    out.linearVelocity[0] = -Math.sin(angle) * speedMs;
    out.linearVelocity[1] = 0;
    out.linearVelocity[2] = Math.cos(angle) * speedMs;
    out.speedMs = speedMs;

    const spinRad = (elapsedSeconds * speedMs) / PREVIEW_WHEEL_RADIUS_M;
    const steerRad = -Math.atan(PREVIEW_WHEELBASE_M / this.radiusM);

    for (let i = 0; i < out.wheels.length; i += 1) {
      const wheel = out.wheels[i];
      if (!wheel) {
        continue;
      }
      wheel.spinRad = spinRad;
      wheel.steerRad = i < 2 ? steerRad : 0;
      wheel.suspensionCompressionM = PREVIEW_STATIC_COMPRESSION_M;
      wheel.contact = true;
    }
  }
}

export function createCarRenderState(): CarRenderState {
  return {
    position: [0, PREVIEW_CG_HEIGHT_M, 0],
    quaternion: [0, 0, 0, 1],
    linearVelocity: [0, 0, 0],
    speedMs: 0,
    wheels: [
      createWheelState(),
      createWheelState(),
      createWheelState(),
      createWheelState(),
    ],
  };
}

function createWheelState(): WheelRenderState {
  return {
    spinRad: 0,
    steerRad: 0,
    suspensionCompressionM: PREVIEW_STATIC_COMPRESSION_M,
    contact: true,
  };
}
