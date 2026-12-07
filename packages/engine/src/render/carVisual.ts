import * as THREE from "three/webgpu";

import type { CarRenderState } from "./types";
import {
  PROTOTYPE_CAR_VISUAL,
  type CarVisualSpec,
} from "./carVisualSpec";

const TAU = Math.PI * 2;

export interface CarVisualLike {
  readonly group: THREE.Group;
  getWheelContactLocalPosition(index: number, out: THREE.Vector3): boolean;
  update(state: CarRenderState): void;
}

/** Placeholder low-poly car. Dimensions come from a visual-only spec for now. */
export class CarVisual implements CarVisualLike {
  readonly group = new THREE.Group();

  private readonly spec: CarVisualSpec;
  private readonly wheelPivots: THREE.Group[] = [];
  private readonly wheelSpins: THREE.Group[] = [];

  constructor(spec: CarVisualSpec = PROTOTYPE_CAR_VISUAL) {
    this.spec = spec;
    this.group.name = "prototype-car";

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xd2512f,
      metalness: 0.34,
      roughness: 0.38,
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: 0x171b20,
      metalness: 0.12,
      roughness: 0.72,
    });
    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x10202c,
      metalness: 0.55,
      roughness: 0.2,
    });
    const headlightMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: 0xfff1b0,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    const tailLightMaterial = new THREE.MeshStandardMaterial({
      color: 0x7a1111,
      emissive: 0xd31d1d,
      emissiveIntensity: 1.4,
      roughness: 0.35,
    });

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(...this.spec.bodySizeM),
      bodyMaterial,
    );
    body.position.set(...this.spec.bodyCenterM);
    this.addMesh(body);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(...this.spec.cabinSizeM),
      glassMaterial,
    );
    cabin.position.set(...this.spec.cabinCenterM);
    this.addMesh(cabin);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(
        this.spec.cabinSizeM[0] * 0.94,
        0.06,
        this.spec.cabinSizeM[2] * 0.94,
      ),
      bodyMaterial,
    );
    roof.position.set(
      this.spec.cabinCenterM[0],
      this.spec.cabinCenterM[1] + this.spec.cabinSizeM[1] * 0.5,
      this.spec.cabinCenterM[2],
    );
    this.addMesh(roof);

    const splitter = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.07, 0.24),
      trimMaterial,
    );
    splitter.position.set(0, -0.24, 1.98);
    this.addMesh(splitter);

    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.16, 0.18),
      trimMaterial,
    );
    rearBumper.position.set(0, -0.16, -2.06);
    this.addMesh(rearBumper);

    const underbody = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.16, 3.7),
      trimMaterial,
    );
    underbody.position.set(0, -0.31, 0);
    this.addMesh(underbody);

    for (const side of [-1, 1]) {
      const headlight = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.11, 0.04),
        headlightMaterial,
      );
      headlight.position.set(side * 0.52, -0.01, 2.06);
      this.addMesh(headlight);

      const tailLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.1, 0.04),
        tailLightMaterial,
      );
      tailLight.position.set(side * 0.55, 0.02, -2.06);
      this.addMesh(tailLight);
    }

    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.05, 0.3),
      trimMaterial,
    );
    wing.position.set(0, 0.46, -1.98);
    this.addMesh(wing);
    for (const side of [-1, 1]) {
      const support = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.22, 0.12),
        trimMaterial,
      );
      support.position.set(side * 0.6, 0.35, -1.98);
      this.addMesh(support);
    }

    const wheelMaterial = new THREE.MeshStandardMaterial({
      color: 0x0d0f12,
      roughness: 0.9,
      metalness: 0.02,
    });
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xaeb7c2,
      roughness: 0.35,
      metalness: 0.65,
    });

    for (const wheelSpec of this.spec.wheels) {
      const wheelGeometry = new THREE.CylinderGeometry(
        wheelSpec.radiusM,
        wheelSpec.radiusM,
        wheelSpec.widthM,
        18,
        1,
        false,
      );
      wheelGeometry.rotateZ(Math.PI / 2);

      const rimGeometry = new THREE.CylinderGeometry(
        wheelSpec.radiusM * 0.58,
        wheelSpec.radiusM * 0.58,
        wheelSpec.widthM * 1.02,
        12,
        1,
        false,
      );
      rimGeometry.rotateZ(Math.PI / 2);

      const pivot = new THREE.Group();
      pivot.name = `wheel-pivot-${wheelSpec.id}`;
      pivot.position.set(...wheelSpec.hardpointM);

      const spin = new THREE.Group();
      spin.name = `wheel-spin-${wheelSpec.id}`;

      const tire = new THREE.Mesh(wheelGeometry, wheelMaterial);
      tire.castShadow = true;
      tire.receiveShadow = true;
      spin.add(tire);

      const rim = new THREE.Mesh(rimGeometry, rimMaterial);
      rim.castShadow = true;
      spin.add(rim);

      const spokeA = new THREE.Mesh(
        new THREE.BoxGeometry(
          wheelSpec.widthM * 1.03,
          wheelSpec.radiusM * 0.14,
          wheelSpec.radiusM * 1.55,
        ),
        rimMaterial,
      );
      spokeA.castShadow = true;
      spin.add(spokeA);

      const spokeB = new THREE.Mesh(
        new THREE.BoxGeometry(
          wheelSpec.widthM * 1.03,
          wheelSpec.radiusM * 1.55,
          wheelSpec.radiusM * 0.14,
        ),
        rimMaterial,
      );
      spokeB.castShadow = true;
      spin.add(spokeB);

      pivot.add(spin);
      this.group.add(pivot);
      this.wheelPivots.push(pivot);
      this.wheelSpins.push(spin);
    }
  }

  /** Local-space contact-patch centre for a wheel, after the latest update. */
  getWheelContactLocalPosition(
    index: number,
    out: THREE.Vector3,
  ): boolean {
    const pivot = this.wheelPivots[index];
    const spec = this.spec.wheels[index];
    if (!pivot || !spec) {
      return false;
    }
    out.set(
      pivot.position.x,
      pivot.position.y - spec.radiusM,
      pivot.position.z,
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

    for (let i = 0; i < this.wheelPivots.length; i += 1) {
      const pivot = this.wheelPivots[i];
      const spin = this.wheelSpins[i];
      const wheelSpec = this.spec.wheels[i];
      const wheelState = state.wheels[i];
      if (!pivot || !spin || !wheelSpec || !wheelState) {
        continue;
      }

      const compression = Math.min(
        this.spec.suspensionRestLengthM - 0.05,
        Math.max(0, wheelState.suspensionCompressionM),
      );
      const suspensionLength =
        this.spec.suspensionRestLengthM - compression;

      pivot.position.set(
        wheelSpec.hardpointM[0],
        wheelSpec.hardpointM[1] - suspensionLength,
        wheelSpec.hardpointM[2],
      );
      // Physics already emits the right-handed Y angle: input +1 (right)
      // becomes a negative steerRad and points the wheel toward world -X.
      pivot.rotation.y = wheelState.steerRad;
      spin.rotation.x = wheelState.spinRad % TAU;
    }
  }

  private addMesh(mesh: THREE.Mesh): void {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
