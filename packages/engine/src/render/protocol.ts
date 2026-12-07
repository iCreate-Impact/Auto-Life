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

export const RENDER_PROTOCOL_VERSION = 1;

export interface RenderInitMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/init";
  canvas: OffscreenCanvas;
  widthCssPx: number;
  heightCssPx: number;
  dpr: number;
  tier: QualityTier;
  backend: BackendPreference;
  stateBuffer?: SharedArrayBuffer;
}

export interface RenderResizeMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/resize";
  widthCssPx: number;
  heightCssPx: number;
  dpr: number;
}

export interface RenderQualityMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/quality";
  tier: QualityTier;
}

export interface RenderCameraMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/camera";
  mode: CameraMode;
}

export interface RenderStateMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/state";
  snapshot: TimedSimSnapshot;
}

export interface RenderTelemetryMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/telemetry";
  telemetry: SimTelemetry;
}

export interface RenderDebugMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/debug";
  forceVectors: boolean;
}

export interface RenderGhostMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/ghost";
  poseTrack: GhostPoseTrack | null;
  startSimTimeSeconds: number;
}

export interface RenderDisposeMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/dispose";
}

export type MainToRenderMessage =
  | RenderInitMessage
  | RenderResizeMessage
  | RenderQualityMessage
  | RenderCameraMessage
  | RenderStateMessage
  | RenderTelemetryMessage
  | RenderDebugMessage
  | RenderGhostMessage
  | RenderDisposeMessage;

export interface RenderReadyMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/ready";
  info: RenderReadyInfo;
}

export interface RenderAssetProgressMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/asset-progress";
  progress: CarAssetLoadProgress;
}

export interface RenderStatsMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/stats";
  stats: RenderStats;
}

export interface RenderErrorMessage {
  v: typeof RENDER_PROTOCOL_VERSION;
  type: "render/error";
  message: string;
  fatal: boolean;
}

export type RenderToMainMessage =
  | RenderReadyMessage
  | RenderAssetProgressMessage
  | RenderStatsMessage
  | RenderErrorMessage;

/**
 * Minimal worker-global contract. Kept local so the engine does not need the
 * WebWorker lib (which conflicts with DOM declarations in the main bundle).
 */
export interface RenderWorkerScope {
  onmessage: ((event: MessageEvent<MainToRenderMessage>) => void) | null;
  postMessage(message: RenderToMainMessage): void;
  requestAnimationFrame?: (callback: (timeMs: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  setTimeout(handler: () => void, timeout?: number): number;
  clearTimeout(handle: number): void;
  close?: () => void;
}
