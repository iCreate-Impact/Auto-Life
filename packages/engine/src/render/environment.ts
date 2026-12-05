import {
  GROUND_SIZE_M,
  WORLD_OBSTACLES,
  type TrackDefinition,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";

import { createCheckerTexture, type GroundCanvas } from "./checkerTexture";
import { createTrackVisual } from "./trackVisual";
import type { QualitySettings } from "./types";

const HORIZON_COLOR = 0xa8c6df;
const ZENITH_COLOR = 0x3f6fa8;
const GROUND_TEXTURE_METERS = 6.25;
const TRACK_GROUND_MARGIN_M = 400;
const SHADOW_EXTENT_M = 30;

export class TrackEnvironment {
  readonly sun: THREE.DirectionalLight;

  private readonly scene: THREE.Scene;
  private readonly sky: THREE.Mesh;
  private readonly groundTexture: THREE.CanvasTexture<GroundCanvas>;
  private shadowMapSize = 0;

  constructor(scene: THREE.Scene, track?: TrackDefinition) {
    this.scene = scene;
    scene.background = new THREE.Color(HORIZON_COLOR);
    scene.fog = new THREE.Fog(HORIZON_COLOR, 70, 160);

    this.sky = createSkyDome();
    scene.add(this.sky);

    const hemisphere = new THREE.HemisphereLight(0xcfe4ff, 0x3b4046, 1.35);
    scene.add(hemisphere);

    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -SHADOW_EXTENT_M;
    shadowCamera.right = SHADOW_EXTENT_M;
    shadowCamera.top = SHADOW_EXTENT_M;
    shadowCamera.bottom = -SHADOW_EXTENT_M;
    shadowCamera.near = 1;
    shadowCamera.far = 130;
    shadowCamera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.groundTexture = createCheckerTexture();
    const groundSizeM = track
      ? Math.max(
          track.boundsM.max[0] - track.boundsM.min[0],
          track.boundsM.max[2] - track.boundsM.min[2],
          2 * GROUND_TEXTURE_METERS,
        ) + TRACK_GROUND_MARGIN_M * 2
      : GROUND_SIZE_M;
    const ground = createGround(this.groundTexture, groundSizeM);
    if (track) {
      ground.position.set(
        (track.boundsM.min[0] + track.boundsM.max[0]) * 0.5,
        -0.12,
        (track.boundsM.min[2] + track.boundsM.max[2]) * 0.5,
      );
    } else {
      ground.position.y = 0;
    }
    scene.add(ground);
    if (track) {
      scene.add(createTrackVisual(track));
    } else {
      for (const obstacle of WORLD_OBSTACLES) {
        scene.add(createObstacle(obstacle));
      }
    }
  }

  applyQuality(quality: QualitySettings): void {
    this.scene.fog = new THREE.Fog(
      HORIZON_COLOR,
      quality.viewDistanceM * 0.42,
      quality.viewDistanceM,
    );

    if (!quality.shadows) {
      this.sun.castShadow = false;
      this.disposeShadowMap();
      this.shadowMapSize = 0;
      return;
    }

    this.sun.castShadow = true;
    if (quality.shadowMapSize !== this.shadowMapSize) {
      this.disposeShadowMap();
      this.sun.shadow.mapSize.set(
        quality.shadowMapSize,
        quality.shadowMapSize,
      );
      this.shadowMapSize = quality.shadowMapSize;
    }
  }

  update(carPosition: readonly [number, number, number]): void {
    this.sun.position.set(
      carPosition[0] - 38,
      carPosition[1] + 58,
      carPosition[2] - 26,
    );
    this.sun.target.position.set(carPosition[0], 0, carPosition[2]);
    this.sky.position.set(carPosition[0], 0, carPosition[2]);
  }

  private disposeShadowMap(): void {
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
  }
}

function createGround(
  texture: THREE.CanvasTexture<GroundCanvas>,
  sizeM: number,
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(sizeM, sizeM);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.94,
    metalness: 0,
  });
  const repeat = Math.max(
    1,
    Math.round(sizeM / GROUND_TEXTURE_METERS),
  );
  texture.repeat.set(repeat, repeat);

  const ground = new THREE.Mesh(geometry, material);
  ground.name = "ground";
  ground.receiveShadow = true;
  return ground;
}

function createObstacle(
  obstacle: (typeof WORLD_OBSTACLES)[number],
): THREE.Mesh {
  const [width, height, depth] = obstacle.halfExtentsM;
  const geometry = new THREE.BoxGeometry(width * 2, height * 2, depth * 2);
  const material = new THREE.MeshStandardMaterial({
    color: obstacle.color,
    roughness: 0.7,
    metalness: 0.05,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `obstacle-${obstacle.id}`;
  mesh.position.set(...obstacle.positionM);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createSkyDome(): THREE.Mesh {
  const radius = 500;
  const geometry = new THREE.SphereGeometry(radius, 32, 16);
  const positions = geometry.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const horizon = new THREE.Color(HORIZON_COLOR);
  const zenith = new THREE.Color(ZENITH_COLOR);
  const sample = new THREE.Color();

  for (let i = 0; i < positions.count; i += 1) {
    const heightFraction = Math.min(
      1,
      Math.max(0, positions.getY(i) / radius),
    );
    const blend = heightFraction * heightFraction * (3 - 2 * heightFraction);
    sample.copy(horizon).lerp(zenith, blend);
    colors[i * 3] = sample.r;
    colors[i * 3 + 1] = sample.g;
    colors[i * 3 + 2] = sample.b;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const material = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    vertexColors: true,
    fog: false,
    depthWrite: false,
    toneMapped: false,
  });

  const sky = new THREE.Mesh(geometry, material);
  sky.name = "sky";
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}
