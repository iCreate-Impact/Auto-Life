import type {
  GhostPoseTrack,
  QualityTier,
  SimTelemetry,
  TimedSimSnapshot,
} from "@auto-life/shared";

import type { CarAssetLoadProgress } from "./carAsset";
import type {
  BackendPreference,
  CameraMode,
  RenderReadyInfo,
  RenderStats,
} from "./types";

export interface RenderHost {
  readonly mode: RenderReadyInfo["mode"];
  readonly readyInfo: RenderReadyInfo;
  setCameraMode(mode: CameraMode): void;
  setQuality(tier: QualityTier): void;
  setForceVectorsVisible(visible: boolean): void;
  setGhostPoseTrack(
    poseTrack: GhostPoseTrack | null,
    startSimTimeSeconds: number,
  ): void;
  pushSimRenderState(snapshot: TimedSimSnapshot): void;
  pushSimTelemetry(telemetry: SimTelemetry): void;
  dispose(): void;
}

export interface RenderHostCallbacks {
  onStats: (stats: RenderStats) => void;
  onError: (message: string) => void;
  /** Optional real progress from the verified car asset fetch/decode. */
  onAssetProgress?: (progress: CarAssetLoadProgress) => void;
}

export interface CreateRenderHostOptions {
  container: HTMLElement;
  tier: QualityTier;
  backend: BackendPreference;
  forceMain: boolean;
  workerFactory?: () => Worker;
  callbacks: RenderHostCallbacks;
  fallbackReason?: string;
  /** When present, both hosts read snapshots directly from this ring. */
  stateBuffer?: SharedArrayBuffer;
}

export interface Viewport {
  widthCssPx: number;
  heightCssPx: number;
  dpr: number;
}

export function getViewport(container: HTMLElement): Viewport {
  const widthCssPx = Math.max(
    1,
    container.clientWidth || window.innerWidth,
  );
  const heightCssPx = Math.max(
    1,
    container.clientHeight || window.innerHeight,
  );
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  return { widthCssPx, heightCssPx, dpr };
}

export function createCanvas(container: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  container.appendChild(canvas);
  return canvas;
}

export function removeCanvas(canvas: HTMLCanvasElement): void {
  canvas.remove();
}
