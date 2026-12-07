import { SIM_WHEEL_COUNT, type SimTelemetry } from "@auto-life/shared";
import * as THREE from "three/webgpu";

import type { CarVisualLike } from "./carVisual";
import type { CarRenderState } from "./types";

const FORCE_SCALE_M_PER_N = 1 / 6000;
const MIN_ARROW_M = 0.02;
const MAX_ARROW_M = 3;
const HEAD_LENGTH_RATIO = 0.28;
const HEAD_WIDTH_RATIO = 0.14;

interface WheelArrows {
  tire: THREE.ArrowHelper;
  normal: THREE.ArrowHelper;
}

/**
 * F5 debug overlay: tire force and normal-load arrows in car-local space.
 * Arrows are visual only and never feed back into physics.
 */
export class TireForceDebug {
  readonly group = new THREE.Group();

  private readonly arrows: WheelArrows[] = [];
  private readonly contact = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private telemetry: SimTelemetry | null = null;

  constructor(private readonly car: CarVisualLike) {
    this.group.name = "tire-force-debug";
    this.group.visible = false;
    this.car.group.add(this.group);

    for (let index = 0; index < SIM_WHEEL_COUNT; index += 1) {
      this.arrows.push({
        tire: this.createArrow(0x7dff8a),
        normal: this.createArrow(0x63d9ff),
      });
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  setTelemetry(telemetry: SimTelemetry): void {
    this.telemetry = telemetry;
  }

  update(state: CarRenderState): void {
    if (!this.group.visible || !this.telemetry) {
      return;
    }

    for (let index = 0; index < this.arrows.length; index += 1) {
      const pair = this.arrows[index];
      const wheel = this.telemetry.wheels[index];
      const wheelState = state.wheels[index];
      if (
        !pair ||
        !wheel ||
        !wheelState ||
        !wheel.contact ||
        !this.car.getWheelContactLocalPosition(index, this.contact)
      ) {
        if (pair) {
          pair.tire.visible = false;
          pair.normal.visible = false;
        }
        continue;
      }

      const steer = wheelState.steerRad;
      const steerSin = Math.sin(steer);
      const steerCos = Math.cos(steer);
      const forwardX = steerSin;
      const forwardZ = steerCos;
      const rightX = steerCos;
      const rightZ = -steerSin;

      const forceX =
        wheel.longitudinalForceN * forwardX +
        wheel.lateralForceN * rightX;
      const forceZ =
        wheel.longitudinalForceN * forwardZ +
        wheel.lateralForceN * rightZ;
      const forceMagnitude = Math.hypot(forceX, forceZ);

      this.direction.set(forceX, 0, forceZ).normalize();
      setArrow(
        pair.tire,
        this.contact,
        this.direction,
        forceMagnitude * FORCE_SCALE_M_PER_N,
      );

      this.direction.set(0, 1, 0);
      setArrow(
        pair.normal,
        this.contact,
        this.direction,
        wheel.normalLoadN * FORCE_SCALE_M_PER_N,
      );
    }
  }

  private createArrow(color: number): THREE.ArrowHelper {
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      0,
      color,
    );
    arrow.visible = false;
    setMaterialDepthTest(arrow.line.material, false);
    setMaterialDepthTest(arrow.cone.material, false);
    arrow.line.renderOrder = 10;
    arrow.cone.renderOrder = 10;
    this.group.add(arrow);
    return arrow;
  }
}

function setMaterialDepthTest(
  material: THREE.Material | THREE.Material[],
  depthTest: boolean,
): void {
  if (Array.isArray(material)) {
    for (const entry of material) {
      entry.depthTest = depthTest;
    }
    return;
  }
  material.depthTest = depthTest;
}

function setArrow(
  arrow: THREE.ArrowHelper,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  lengthM: number,
): void {
  const length = Math.min(MAX_ARROW_M, Math.max(0, lengthM));
  if (length < MIN_ARROW_M) {
    arrow.visible = false;
    return;
  }
  arrow.visible = true;
  arrow.position.copy(origin);
  arrow.setDirection(direction);
  arrow.setLength(
    length,
    Math.min(0.24, length * HEAD_LENGTH_RATIO),
    Math.min(0.12, length * HEAD_WIDTH_RATIO),
  );
}
