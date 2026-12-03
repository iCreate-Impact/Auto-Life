import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";

import { CameraRig } from "./cameraRig";
import { CarVisual } from "./carVisual";
import { createCarRenderState } from "./carRenderState";
import type { CarRenderState } from "./types";

function stateWithYaw(yawRad: number): CarRenderState {
  const state = createCarRenderState();
  state.position[0] = 0;
  state.position[1] = 0.5;
  state.position[2] = 0;
  state.quaternion[0] = 0;
  state.quaternion[1] = Math.sin(yawRad * 0.5);
  state.quaternion[2] = 0;
  state.quaternion[3] = Math.cos(yawRad * 0.5);
  state.speedMs = 12;
  return state;
}

describe("steering visuals", () => {
  it("projects the car's actual right side to screen-right", () => {
    const state = stateWithYaw(-0.5);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
    const rig = new CameraRig(camera);
    rig.update(state, 1 / 60);
    camera.updateMatrixWorld(true);

    const quaternion = new THREE.Quaternion(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3],
    );
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    const right = new THREE.Vector3()
      .crossVectors(forward, new THREE.Vector3(0, 1, 0))
      .normalize();
    const center = new THREE.Vector3(
      state.position[0],
      state.position[1],
      state.position[2],
    );
    const rightPoint = center
      .clone()
      .addScaledVector(right, 4)
      .add(new THREE.Vector3(0, 0.4, 0));
    const leftPoint = center
      .clone()
      .addScaledVector(right, -4)
      .add(new THREE.Vector3(0, 0.4, 0));

    rightPoint.project(camera);
    leftPoint.project(camera);

    expect(rightPoint.x).toBeGreaterThan(0.05);
    expect(leftPoint.x).toBeLessThan(-0.05);
  });

  it("applies a negative steer angle to the front-left visual pivot", () => {
    const visual = new CarVisual();
    const state = createCarRenderState();
    const frontLeft = state.wheels[0];
    const frontRight = state.wheels[1];
    expect(frontLeft).toBeDefined();
    expect(frontRight).toBeDefined();
    if (!frontLeft || !frontRight) {
      return;
    }
    frontLeft.steerRad = -0.4;
    frontRight.steerRad = -0.4;

    visual.update(state);

    const pivot = visual.group.getObjectByName(
      "wheel-pivot-frontLeft",
    ) as THREE.Group | undefined;
    expect(pivot).toBeInstanceOf(THREE.Group);
    if (!pivot) {
      return;
    }
    expect(pivot.rotation.y).toBeCloseTo(-0.4, 12);
    expect(pivot.position.x).toBeGreaterThan(0);

    const wheelForward = new THREE.Vector3(0, 0, 1).applyEuler(
      pivot.rotation,
    );
    expect(wheelForward.x).toBeLessThan(0);
  });
});
