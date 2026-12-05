import {
  SOLARIA_GP,
  type QualityTier,
  type SimTelemetry,
} from "@auto-life/shared";
import * as THREE from "three/webgpu";
import { WebGPURenderer } from "three/webgpu";

import { CameraRig } from "./cameraRig";
import { loadCarVisual } from "./carAsset";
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
}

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

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly environment: TrackEnvironment,
    private readonly car: CarVisualLike,
    private readonly cameraRig: CameraRig,
    quality: QualitySettings,
    viewport: { widthCssPx: number; heightCssPx: number; dpr: number },
  ) {
    this.quality = quality;
    this.cssWidthPx = viewport.widthCssPx;
    this.cssHeightPx = viewport.heightCssPx;
    this.dpr = viewport.dpr;
    this.tireForceDebug = new TireForceDebug(car);
    this.applyViewport();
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

    const loadedCar = await loadCarVisual(renderer);
    const car = loadedCar.visual;
    scene.add(car.group);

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
