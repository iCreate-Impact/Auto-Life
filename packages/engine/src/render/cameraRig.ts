import * as THREE from "three/webgpu";

import type { CameraMode, CarRenderState } from "./types";

const UP = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  private mode: CameraMode = "chase";
  private initialized = false;
  private currentFov = 60;

  private readonly chasePosition = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  setMode(mode: CameraMode): void {
    if (mode === this.mode) {
      return;
    }
    this.mode = mode;
    this.initialized = false;
  }

  getMode(): CameraMode {
    return this.mode;
  }

  update(state: CarRenderState, dtSeconds: number): void {
    this.quaternion.set(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3],
    );
    this.forward.set(0, 0, 1).applyQuaternion(this.quaternion);

    if (this.mode === "hood") {
      this.offset.set(0, 0.62, 0.82).applyQuaternion(this.quaternion);
      this.camera.position.set(
        state.position[0] + this.offset.x,
        state.position[1] + this.offset.y,
        state.position[2] + this.offset.z,
      );

      this.offset.set(0, 0.5, 14).applyQuaternion(this.quaternion);
      this.lookTarget.set(
        state.position[0] + this.offset.x,
        state.position[1] + this.offset.y,
        state.position[2] + this.offset.z,
      );
      this.camera.up.copy(UP);
      this.camera.lookAt(this.lookTarget);
      this.setFov(70);
      return;
    }

    const speed = state.speedMs;
    const distance = 5.2 + Math.min(speed * 0.06, 1.8);
    const lookAhead = 3.4 + Math.min(speed * 0.12, 4);

    this.desiredPosition.set(
      state.position[0] - this.forward.x * distance,
      state.position[1] + 1.65,
      state.position[2] - this.forward.z * distance,
    );
    this.desiredLook.set(
      state.position[0] + this.forward.x * lookAhead,
      state.position[1] + 0.65,
      state.position[2] + this.forward.z * lookAhead,
    );

    if (!this.initialized) {
      this.chasePosition.copy(this.desiredPosition);
      this.lookTarget.copy(this.desiredLook);
      this.initialized = true;
    } else {
      const positionAlpha = 1 - Math.exp(-5 * dtSeconds);
      const lookAlpha = 1 - Math.exp(-8 * dtSeconds);
      this.chasePosition.lerp(this.desiredPosition, positionAlpha);
      this.lookTarget.lerp(this.desiredLook, lookAlpha);
    }

    this.camera.position.copy(this.chasePosition);
    this.camera.up.copy(UP);
    this.camera.lookAt(this.lookTarget);
    this.setFov(58 + Math.min(speed * 0.32, 14));
  }

  private setFov(fov: number): void {
    if (Math.abs(fov - this.currentFov) < 0.05) {
      return;
    }
    this.currentFov = fov;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
