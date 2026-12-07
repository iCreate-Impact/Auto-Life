import {
  PROTOTYPE_CAR_DEFINITION,
  type AssetManifest,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";

import { selectCarLod } from "./carAsset";
import { LoadedCarVisual } from "./loadedCarVisual";
import { createCarRenderState } from "./carRenderState";

function fullDroopPosition(
  hardpointM: readonly [number, number, number],
): [number, number, number] {
  return [
    hardpointM[0],
    hardpointM[1] - PROTOTYPE_CAR_DEFINITION.suspension.restLengthM,
    hardpointM[2],
  ];
}

function createScene(): THREE.Group {
  const scene = new THREE.Group();
  scene.name = "kestrel-240";
  for (const wheel of PROTOTYPE_CAR_DEFINITION.wheels) {
    const pivot = new THREE.Group();
    pivot.name = wheel.id;
    pivot.position.set(...fullDroopPosition(wheel.hardpointM));
    const tire = new THREE.Mesh(
      new THREE.BoxGeometry(wheel.widthM, wheel.radiusM * 2, wheel.radiusM * 2),
      new THREE.MeshStandardMaterial(),
    );
    tire.name = `${wheel.id}-tire`;
    pivot.add(tire);
    scene.add(pivot);
  }
  return scene;
}

describe("LoadedCarVisual", () => {
  it("accepts the car JSON wheel contract and applies runtime wheel state", () => {
    const visual = new LoadedCarVisual({
      scene: createScene(),
      car: PROTOTYPE_CAR_DEFINITION,
      wheelNodes: {
        frontLeft: "frontLeft",
        frontRight: "frontRight",
        rearLeft: "rearLeft",
        rearRight: "rearRight",
      },
    });

    const translations = visual.getWheelTranslations();
    expect(translations.frontLeft).toEqual(
      fullDroopPosition([0.82, 0, 1.28]),
    );
    expect(translations.rearRight).toEqual(
      fullDroopPosition([-0.82, 0, -1.3]),
    );

    const state = createCarRenderState();
    const frontLeft = state.wheels[0];
    expect(frontLeft).toBeDefined();
    if (!frontLeft) {
      return;
    }
    frontLeft.suspensionCompressionM = 0.1;
    frontLeft.steerRad = 0.35;
    frontLeft.spinRad = Math.PI * 0.5;

    visual.update(state);

    const pivot = visual.group.getObjectByName("frontLeft");
    const spin = visual.group.getObjectByName("frontLeft-spin");
    expect(pivot).toBeInstanceOf(THREE.Group);
    expect(spin).toBeInstanceOf(THREE.Group);
    if (!pivot || !spin) {
      return;
    }
    expect(pivot.position.y).toBeCloseTo(
      -PROTOTYPE_CAR_DEFINITION.suspension.restLengthM + 0.1,
      12,
    );
    expect(pivot.rotation.y).toBeCloseTo(0.35, 12);
    expect(spin.rotation.x).toBeCloseTo(Math.PI * 0.5, 12);

    const contact = new THREE.Vector3();
    expect(visual.getWheelContactLocalPosition(0, contact)).toBe(true);
    const frontLeftDefinition = PROTOTYPE_CAR_DEFINITION.wheels[0];
    expect(frontLeftDefinition).toBeDefined();
    if (!frontLeftDefinition) {
      return;
    }
    expect(contact.y).toBeCloseTo(
      pivot.position.y - frontLeftDefinition.radiusM,
      12,
    );
  });

  it("rejects a missing wheel node", () => {
    const scene = createScene();
    const frontLeft = scene.getObjectByName("frontLeft");
    expect(frontLeft).toBeDefined();
    if (frontLeft) {
      scene.remove(frontLeft);
    }
    expect(
      () =>
        new LoadedCarVisual({
          scene,
          car: PROTOTYPE_CAR_DEFINITION,
          wheelNodes: {
            frontLeft: "frontLeft",
            frontRight: "frontRight",
            rearLeft: "rearLeft",
            rearRight: "rearRight",
          },
        }),
    ).toThrow(/frontLeft/);
  });

  it("rejects a wheel node that is not at full droop", () => {
    const scene = createScene();
    const pivot = scene.getObjectByName("frontLeft");
    expect(pivot).toBeDefined();
    if (!pivot) {
      return;
    }
    pivot.position.y = 0;
    expect(
      () =>
        new LoadedCarVisual({
          scene,
          car: PROTOTYPE_CAR_DEFINITION,
          wheelNodes: {
            frontLeft: "frontLeft",
            frontRight: "frontRight",
            rearLeft: "rearLeft",
            rearRight: "rearRight",
          },
        }),
    ).toThrow(/expected full-droop position/);
  });
});

describe("selectCarLod", () => {
  const manifest: AssetManifest = {
    schemaVersion: 1,
    id: "test",
    buildId: "0123456789abcdef",
    baseUrl: "/assets/",
    assets: [
      {
        key: "kestrel-240-lod0",
        kind: "model",
        url: "cars/kestrel-240/kestrel-240.lod0.glb",
        mimeType: "model/gltf-binary",
        bytes: 1,
        sha256: "0".repeat(64),
        meta: { lod: 0, group: "car.kestrel-240" },
      },
      {
        key: "kestrel-240-lod1",
        kind: "model",
        url: "cars/kestrel-240/kestrel-240.lod1.glb",
        mimeType: "model/gltf-binary",
        bytes: 1,
        sha256: "0".repeat(64),
        meta: { lod: 1, group: "car.kestrel-240" },
      },
    ],
    zones: [],
  };

  it("selects the requested car LOD", () => {
    expect(selectCarLod(manifest, "kestrel-240", 1)?.key).toBe(
      "kestrel-240-lod1",
    );
    expect(selectCarLod(manifest, "kestrel-240", 0)?.key).toBe(
      "kestrel-240-lod0",
    );
  });

  it("returns null when the car or LOD is absent", () => {
    expect(selectCarLod(manifest, "pipit-130", 0)).toBeNull();
    expect(selectCarLod(manifest, "kestrel-240", 2)).toBeNull();
  });
});
