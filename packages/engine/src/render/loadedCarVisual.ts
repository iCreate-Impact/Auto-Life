import {
  CAR_WHEEL_IDS,
  type CarDefinition,
  type CarWheelId,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";

import type { CarVisualLike } from "./carVisual";
import type { CarRenderState } from "./types";

const TAU = Math.PI * 2;
const MIN_SUSPENSION_LENGTH_M = 0.05;
const WHEEL_TRANSLATION_TOLERANCE_M = 0.01;

export interface LoadedCarVisualOptions {
  readonly scene: THREE.Group;
  readonly car: CarDefinition;
  readonly wheelNodes: Readonly<Record<string, string>>;
}

interface WheelRig {
  readonly id: CarWheelId;
  readonly pivot: THREE.Object3D;
  readonly spin: THREE.Group;
  readonly hardpointM: readonly [number, number, number];
  readonly restTranslationM: readonly [number, number, number];
  readonly radiusM: number;
}

/**
 * GLB-backed car visual. The asset owns the body and wheel meshes; runtime owns
 * steering, suspension offset, and spin so the physics wheel state stays the
 * only source of truth.
 */
export class LoadedCarVisual implements CarVisualLike {
  readonly group: THREE.Group;

  private readonly car: CarDefinition;
  private readonly wheels: WheelRig[] = [];

  constructor(options: LoadedCarVisualOptions) {
    this.group = options.scene;
    this.car = options.car;
    this.group.name = `loaded-car:${options.car.id}`;

    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });

    for (const wheel of options.car.wheels) {
      const nodeName = options.wheelNodes[wheel.id];
      if (!nodeName) {
        throw new Error(
          `Car asset is missing the wheel node name for ${wheel.id}.`,
        );
      }
      const pivot = this.group.getObjectByName(nodeName);
      if (!pivot) {
        throw new Error(`Car asset is missing wheel node "${nodeName}".`);
      }
      if (pivot instanceof THREE.Mesh) {
        throw new Error(
          `Wheel node "${nodeName}" must be an empty pivot, not a mesh.`,
        );
      }
      this.verifyWheelTranslation(wheel.id, pivot, wheel.hardpointM);

      const spin = new THREE.Group();
      spin.name = `${wheel.id}-spin`;
      for (const child of [...pivot.children]) {
        spin.add(child);
      }
      pivot.add(spin);

      this.wheels.push({
        id: wheel.id,
        pivot,
        spin,
        hardpointM: wheel.hardpointM,
        restTranslationM: [
          pivot.position.x,
          pivot.position.y,
          pivot.position.z,
        ],
        radiusM: wheel.radiusM,
      });
    }

    if (this.wheels.length !== CAR_WHEEL_IDS.length) {
      throw new Error(
        `Car asset resolved ${this.wheels.length} wheels; expected ${CAR_WHEEL_IDS.length}.`,
      );
    }
  }

  /** Full-droop wheel-node translations in car-local space, for boot checks. */
  getWheelTranslations(): Record<
    string,
    readonly [number, number, number]
  > {
    return Object.fromEntries(
      this.wheels.map((wheel) => [wheel.id, wheel.restTranslationM]),
    );
  }

  getWheelContactLocalPosition(
    index: number,
    out: THREE.Vector3,
  ): boolean {
    const wheel = this.wheels[index];
    if (!wheel) {
      return false;
    }
    out.set(
      wheel.pivot.position.x,
      wheel.pivot.position.y - wheel.radiusM,
      wheel.pivot.position.z,
    );
    return true;
  }

  update(state: CarRenderState): void {
    this.group.position.set(
      state.position[0],
      state.position[1],
      state.position[2],
    );
    this.group.quaternion.set(
      state.quaternion[0],
      state.quaternion[1],
      state.quaternion[2],
      state.quaternion[3],
    );

    for (let index = 0; index < this.wheels.length; index += 1) {
      const wheel = this.wheels[index];
      const wheelState = state.wheels[index];
      if (!wheel || !wheelState) {
        continue;
      }
      const compression = Math.min(
        this.car.suspension.restLengthM - MIN_SUSPENSION_LENGTH_M,
        Math.max(0, wheelState.suspensionCompressionM),
      );
      const suspensionLength =
        this.car.suspension.restLengthM - compression;

      wheel.pivot.position.set(
        wheel.hardpointM[0],
        wheel.hardpointM[1] - suspensionLength,
        wheel.hardpointM[2],
      );
      wheel.pivot.rotation.y = wheelState.steerRad;
      wheel.spin.rotation.x = wheelState.spinRad % TAU;
    }
  }

  private verifyWheelTranslation(
    id: CarWheelId,
    pivot: THREE.Object3D,
    hardpointM: readonly [number, number, number],
  ): void {
    const expectedY = hardpointM[1] - this.car.suspension.restLengthM;
    const actual = pivot.position;
    const offset = Math.hypot(
      actual.x - hardpointM[0],
      actual.y - expectedY,
      actual.z - hardpointM[2],
    );
    if (offset > WHEEL_TRANSLATION_TOLERANCE_M) {
      throw new Error(
        `Wheel node "${id}" is ${offset.toFixed(3)} m from the expected ` +
          `full-droop position.`,
      );
    }
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
  }
}
