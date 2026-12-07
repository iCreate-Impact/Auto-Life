import {
  sampleGhostPose,
  SOLARIA_GP,
  type GhostPoseSampleOut,
  type GhostPoseTrack,
  type QualityTier,
  type SimTelemetry,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";
import { WebGPURenderer } from "three/webgpu";

import { CameraRig } from "./cameraRig";
import { loadCarVisual, type CarAssetLoadProgress } from "./carAsset";
import { createCarRenderState } from "./carRenderState";
import type { CarVisualLike } from "./carVisual";
import { TrackEnvironment } from "./environment";
import { QUALITY_PRESETS } from "./quality";
import { TireForceDebug } from "./tireForceDebug";
import type {
  BackendPreference,
  CameraMode,
  CarAssetInfo,
  CarRenderState,
  QualitySettings,
  RenderBackend,
} from "./types";

export interface CreateSceneRendererOptions {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  widthCssPx: number;
  heightCssPx: number;
  dpr: number;
  tier: QualityTier;
  backend: BackendPreference;
  onAssetProgress?: (progress: CarAssetLoadProgress) => void;
}

const GHOST_WHEEL_RADIUS_M = 0.33;

export interface SceneRendererInitResult {
  sceneRenderer: SceneRenderer;
  backend: RenderBackend;
  quality: QualitySettings;
  carAsset: CarAssetInfo;
  fallbackReason?: string;
}

interface CreatedRenderer {
  renderer: WebGPURenderer;
  backend: RenderBackend;
  fallbackReason?: string;
}

interface FrameInfo {
  drawCalls: number;
  triangles: number;
  widthPx: number;
  heightPx: number;
  renderScale: number;
}

export class SceneRenderer {
  private cssWidthPx: number;
  private cssHeightPx: number;
  private dpr: number;
  private widthPx = 1;
  private heightPx = 1;
  private quality: QualitySettings;
  private adaptiveScale = 1;
  private readonly tireForceDebug: TireForceDebug;
  private readonly ghost: CarVisualLike | null;
  private readonly ghostState = createCarRenderState();
  private readonly ghostSample: GhostPoseSampleOut = {
    positionM: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    speedMs: 0,
    gear: 0,
  };
  private ghostPoseTrack: GhostPoseTrack | null = null;
  private ghostStartSimTimeSeconds = 0;
  private ghostSpinRad = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly environment: TrackEnvironment,
    private readonly car: CarVisualLike,
    private readonly cameraRig: CameraRig,
    quality: QualitySettings,
    viewport: { widthCssPx: number; heightCssPx: number; dpr: number },
    ghost: CarVisualLike | null = null,
  ) {
    this.quality = quality;
    this.cssWidthPx = viewport.widthCssPx;
    this.cssHeightPx = viewport.heightCssPx;
    this.dpr = viewport.dpr;
    this.tireForceDebug = new TireForceDebug(car);
    this.ghost = ghost;
    if (this.ghost) {
      this.ghost.group.visible = false;
    }
    this.applyViewport();
  }

  setGhostPoseTrack(
    poseTrack: GhostPoseTrack | null,
    startSimTimeSeconds: number,
  ): void {
    this.ghostPoseTrack = poseTrack;
    this.ghostStartSimTimeSeconds = startSimTimeSeconds;
    this.ghostSpinRad = 0;
    if (!poseTrack && this.ghost) {
      this.ghost.group.visible = false;
    }
  }

  setViewport(widthCssPx: number, heightCssPx: number, dpr: number): void {
    this.cssWidthPx = widthCssPx;
    this.cssHeightPx = heightCssPx;
    this.dpr = dpr;
    this.applyViewport();
  }

  setQuality(tier: QualityTier): void {
    this.quality = QUALITY_PRESETS[tier];
    this.adaptiveScale = 1;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.environment.applyQuality(this.quality);
    this.applyViewport();
  }

  setAdaptiveScale(scale: number): void {
    const next = Math.min(1, Math.max(0.55, scale));
    if (Math.abs(next - this.adaptiveScale) < 1e-4) {
      return;
    }
    this.adaptiveScale = next;
    this.applyViewport();
  }

  getAdaptiveScale(): number {
    return this.adaptiveScale;
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraRig.setMode(mode);
  }

  setSimTelemetry(telemetry: SimTelemetry): void {
    this.tireForceDebug.setTelemetry(telemetry);
  }

  setForceVectorsVisible(visible: boolean): void {
    this.tireForceDebug.setVisible(visible);
  }

  update(state: CarRenderState, dtSeconds: number): void {
    this.car.update(state);
    this.tireForceDebug.update(state);
    this.environment.update(state.position);
    this.cameraRig.update(state, dtSeconds);
    this.updateGhost(state, dtSeconds);
  }

  private updateGhost(state: CarRenderState, dtSeconds: number): void {
    const ghost = this.ghost;
    const track = this.ghostPoseTrack;
    if (!ghost || !track) {
      return;
    }
    const elapsedSeconds = state.simTimeSeconds - this.ghostStartSimTimeSeconds;
    if (elapsedSeconds < 0 || elapsedSeconds > track.durationSeconds) {
      ghost.group.visible = false;
      return;
    }
    if (!sampleGhostPose(track, elapsedSeconds, this.ghostSample)) {
      ghost.group.visible = false;
      return;
    }
    ghost.group.visible = true;
    this.ghostSpinRad +=
      (this.ghostSample.speedMs * dtSeconds) / GHOST_WHEEL_RADIUS_M;
    const ghostState = this.ghostState;
    ghostState.simTimeSeconds = state.simTimeSeconds;
    ghostState.position[0] = this.ghostSample.positionM[0];
    ghostState.position[1] = this.ghostSample.positionM[1];
    ghostState.position[2] = this.ghostSample.positionM[2];
    ghostState.quaternion[0] = this.ghostSample.rotation[0];
    ghostState.quaternion[1] = this.ghostSample.rotation[1];
    ghostState.quaternion[2] = this.ghostSample.rotation[2];
    ghostState.quaternion[3] = this.ghostSample.rotation[3];
    ghostState.speedMs = this.ghostSample.speedMs;
    for (const wheel of ghostState.wheels) {
      wheel.spinRad = this.ghostSpinRad;
      wheel.steerRad = 0;
      wheel.suspensionCompressionM = 0.08;
      wheel.contact = true;
    }
    ghost.update(ghostState);
  }

  render(): void {
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  getFrameInfo(): FrameInfo {
    const renderInfo = this.renderer.info.render;
    return {
      drawCalls: renderInfo.drawCalls,
      triangles: renderInfo.triangles,
      widthPx: this.widthPx,
      heightPx: this.heightPx,
      renderScale: this.quality.resolutionScale * this.adaptiveScale,
    };
  }

  async dispose(): Promise<void> {
    disposeScene(this.scene);
    await this.renderer.dispose();
  }

  private applyViewport(): void {
    const scale = this.quality.resolutionScale * this.adaptiveScale;
    this.widthPx = Math.max(
      1,
      Math.round(this.cssWidthPx * this.dpr * scale),
    );
    this.heightPx = Math.max(
      1,
      Math.round(this.cssHeightPx * this.dpr * scale),
    );

    this.renderer.setSize(this.widthPx, this.heightPx, false);
    this.camera.aspect = this.cssWidthPx / Math.max(1, this.cssHeightPx);
    this.camera.updateProjectionMatrix();
  }
}

export async function initSceneRenderer(
  options: CreateSceneRendererOptions,
): Promise<SceneRendererInitResult> {
  const created = await createRenderer(options.canvas, options.backend);
  const renderer = created.renderer;
  const quality = QUALITY_PRESETS[options.tier];

  try {
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 800);
    const environment = new TrackEnvironment(scene, SOLARIA_GP);
    environment.applyQuality(quality);

    const loadedCar = await loadCarVisual(renderer, {
      onProgress: options.onAssetProgress,
    });
    const car = loadedCar.visual;
    scene.add(car.group);

    const ghostLoaded = await loadCarVisual(renderer);
    const ghost = ghostLoaded.visual;
    styleGhostVisual(ghost);
    scene.add(ghost.group);

    const cameraRig = new CameraRig(camera);
    const sceneRenderer = new SceneRenderer(
      renderer,
      scene,
      camera,
      environment,
      car,
      cameraRig,
      quality,
      {
        widthCssPx: options.widthCssPx,
        heightCssPx: options.heightCssPx,
        dpr: options.dpr,
      },
      ghost,
    );

    return {
      sceneRenderer,
      backend: created.backend,
      quality,
      carAsset: loadedCar.info,
      fallbackReason:
        created.fallbackReason ??
        (created.backend === "webgl2" && options.backend === "auto"
          ? "WebGPU was unavailable; using the WebGL2 backend."
          : undefined),
    };
  } catch (error) {
    await renderer.dispose().catch(() => undefined);
    throw error;
  }
}

async function createRenderer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  preference: BackendPreference,
): Promise<CreatedRenderer> {
  const build = (forceWebGL: boolean): WebGPURenderer =>
    new WebGPURenderer({
      canvas,
      antialias: false,
      alpha: false,
      forceWebGL,
    });

  if (preference === "webgl2") {
    const renderer = build(true);
    await renderer.init();
    return { renderer, backend: "webgl2" };
  }

  if (preference === "webgpu") {
    const renderer = build(false);
    try {
      await renderer.init();
    } catch (error) {
      await renderer.dispose().catch(() => undefined);
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`WebGPU initialization failed: ${reason}`);
    }
    const backend = renderer.backend as {
      isWebGPUBackend?: boolean;
    };
    if (!backend.isWebGPUBackend) {
      await renderer.dispose().catch(() => undefined);
      throw new Error(
        "WebGPU backend unavailable; the renderer fell back to WebGL2.",
      );
    }
    return { renderer, backend: "webgpu" };
  }

  let renderer = build(false);
  try {
    await renderer.init();
  } catch (error) {
    await renderer.dispose().catch(() => undefined);
    const reason = error instanceof Error ? error.message : String(error);
    renderer = build(true);
    await renderer.init();
    return {
      renderer,
      backend: "webgl2",
      fallbackReason: `WebGPU initialization failed: ${reason}`,
    };
  }

  const backend = renderer.backend as {
    isWebGPUBackend?: boolean;
  };
  return {
    renderer,
    backend: backend.isWebGPUBackend ? "webgpu" : "webgl2",
  };
}

function styleGhostVisual(visual: CarVisualLike): void {
  visual.group.visible = false;
  visual.group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) {
      return;
    }
    object.castShadow = false;
    object.receiveShadow = false;
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    const ghostMaterials = materials.map((material) => {
      const clone = material.clone();
      clone.transparent = true;
      clone.opacity = 0.38;
      clone.depthWrite = false;
      if ("color" in clone && clone.color instanceof THREE.Color) {
        clone.color.setHex(0x70a8ff);
      }
      return clone;
    });
    object.material = Array.isArray(object.material)
      ? ghostMaterials
      : (ghostMaterials[0] ?? object.material);
    object.renderOrder = 2;
  });
}

function disposeScene(scene: THREE.Scene): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  scene.traverse((object) => {
    const renderable = object as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (renderable.geometry) {
      geometries.add(renderable.geometry);
    }
    if (renderable.material) {
      const list = Array.isArray(renderable.material)
        ? renderable.material
        : [renderable.material];
      for (const material of list) {
        materials.add(material);
      }
    }
  });

  for (const material of materials) {
    const values = material as unknown as Record<string, unknown>;
    for (const key of Object.keys(values)) {
      const value = values[key];
      if (value instanceof THREE.Texture) {
        textures.add(value);
      }
    }
  }

  for (const texture of textures) {
    texture.dispose();
  }
  for (const material of materials) {
    material.dispose();
  }
  for (const geometry of geometries) {
    geometry.dispose();
  }
}
