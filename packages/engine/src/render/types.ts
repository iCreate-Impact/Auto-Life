import type {
  QualityTier,
  SimStateChannel,
} from "@auto-life/shared";

export type RenderBackend = "webgpu" | "webgl2";
export type RenderMode = "worker" | "main";
export type BackendPreference = "auto" | "webgl2" | "webgpu";
export type CameraMode = "chase" | "hood";

export interface QualitySettings {
  readonly tier: QualityTier;
  readonly resolutionScale: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly viewDistanceM: number;
}

export interface RenderStats {
  fps: number;
  frameMsAvg: number;
  frameMsP95: number;
  frameMsMax: number;
  renderMsAvg: number;
  drawCalls: number;
  triangles: number;
  stateAgeMs: number;
  widthPx: number;
  heightPx: number;
  renderScale: number;
}

export interface CarAssetInfo {
  source: "glb" | "placeholder";
  key: string | null;
  lod: number | null;
  buildId: string | null;
  wheelNodes: readonly string[];
  wheelTranslations: Readonly<
    Record<string, readonly [number, number, number]>
  >;
  triangles: number | null;
  /** Why the procedural placeholder was used instead of the manifest asset. */
  fallbackReason?: string;
}

export interface RenderReadyInfo {
  backend: RenderBackend;
  mode: RenderMode;
  offscreenCanvas: boolean;
  tier: QualityTier;
  stateChannel: SimStateChannel;
  quality: QualitySettings;
  widthCssPx: number;
  heightCssPx: number;
  fallbackReason?: string;
  carAsset?: CarAssetInfo;
}

export interface WheelRenderState {
  spinRad: number;
  steerRad: number;
  suspensionCompressionM: number;
  contact: boolean;
}

export interface CarRenderState {
  /** Interpolated simulation clock; useful for time-based ghost playback. */
  simTimeSeconds: number;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  linearVelocity: [number, number, number];
  speedMs: number;
  yawRateRadS: number;
  wheels: WheelRenderState[];
}

export interface CarStateTiming {
  /** Age of the newest snapshot that had arrived when the frame was sampled. */
  latestStateAgeMs: number;
  /** Age of the interpolated state actually rendered this frame. */
  displayedStateAgeMs: number;
}

export interface CarRenderStateSource {
  sample(
    elapsedSeconds: number,
    out: CarRenderState,
  ): CarStateTiming | null;
}

export interface FrameScheduler {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}
