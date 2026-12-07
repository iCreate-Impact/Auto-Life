import type {
  CameraMode,
  CarAssetLoadProgress,
  RenderBackend,
  RenderMode,
  RenderReadyInfo,
  RenderStats,
} from "@auto-life/engine";
import type {
  GhostDefinition,
  GhostPoseTrack,
  QualityTier,
  SessionSnapshot,
  SimReplayResult,
  SimStateChannel,
  SimStats,
  SimTelemetry,
} from "@auto-life/shared";
import { create } from "zustand";

export type GamePhase = "booting" | "ready" | "error";

interface GameStore {
  phase: GamePhase;
  readyInfo: RenderReadyInfo | null;
  backend: RenderBackend | null;
  renderMode: RenderMode | null;
  tier: QualityTier | null;
  stateChannel: SimStateChannel | null;
  cameraMode: CameraMode;
  assistsEnabled: boolean;
  stats: RenderStats | null;
  assetProgress: CarAssetLoadProgress | null;
  simStats: SimStats | null;
  simTelemetry: SimTelemetry | null;
  simSession: SessionSnapshot | null;
  hudSpeedMs: number;
  debugOverlayVisible: boolean;
  forceVectorsVisible: boolean;
  recording: boolean;
  lastReplayResult: SimReplayResult | null;
  ghostCandidate: GhostDefinition | null;
  ghostPoseTrack: GhostPoseTrack | null;
  ghostReplayResult: SimReplayResult | null;
  ghostDeltaSeconds: number | null;
  ghostStatus: "idle" | "loading" | "ready" | "error";
  notice: string | null;
  error: string | null;
  setBooting: () => void;
  setReady: (info: RenderReadyInfo) => void;
  setError: (message: string) => void;
  setNotice: (message: string | null) => void;
  setStats: (stats: RenderStats) => void;
  setAssetProgress: (progress: CarAssetLoadProgress | null) => void;
  setSimStats: (stats: SimStats) => void;
  setSimTelemetry: (telemetry: SimTelemetry) => void;
  setSimSession: (session: SessionSnapshot) => void;
  setHudSpeed: (speedMs: number) => void;
  setTier: (tier: QualityTier) => void;
  setCameraMode: (mode: CameraMode) => void;
  setAssistsEnabled: (enabled: boolean) => void;
  setDebugOverlayVisible: (visible: boolean) => void;
  setForceVectorsVisible: (visible: boolean) => void;
  setRecording: (recording: boolean) => void;
  setLastReplayResult: (result: SimReplayResult | null) => void;
  setGhostCandidate: (ghost: GhostDefinition | null) => void;
  setGhostPose: (
    track: GhostPoseTrack | null,
    replay: SimReplayResult | null,
  ) => void;
  setGhostDelta: (deltaSeconds: number | null) => void;
  setGhostStatus: (status: "idle" | "loading" | "ready" | "error") => void;
}

export const useGameStore = create<GameStore>((set) => ({
  phase: "booting",
  readyInfo: null,
  backend: null,
  renderMode: null,
  tier: null,
  stateChannel: null,
  cameraMode: "chase",
  assistsEnabled: true,
  stats: null,
  assetProgress: null,
  simStats: null,
  simTelemetry: null,
  simSession: null,
  hudSpeedMs: 0,
  debugOverlayVisible: false,
  forceVectorsVisible: false,
  recording: false,
  lastReplayResult: null,
  ghostCandidate: null,
  ghostPoseTrack: null,
  ghostReplayResult: null,
  ghostDeltaSeconds: null,
  ghostStatus: "idle",
  notice: null,
  error: null,
  setBooting: () =>
    set({
      phase: "booting",
      readyInfo: null,
      backend: null,
      renderMode: null,
      tier: null,
      stateChannel: null,
      error: null,
      stats: null,
      assetProgress: null,
      simStats: null,
      simTelemetry: null,
      simSession: null,
      hudSpeedMs: 0,
      debugOverlayVisible: false,
      forceVectorsVisible: false,
      recording: false,
      lastReplayResult: null,
      ghostCandidate: null,
      ghostPoseTrack: null,
      ghostReplayResult: null,
      ghostDeltaSeconds: null,
      ghostStatus: "idle",
      notice: null,
      cameraMode: "chase",
      assistsEnabled: true,
    }),
  setReady: (info) =>
    set({
      phase: "ready",
      readyInfo: info,
      backend: info.backend,
      renderMode: info.mode,
      tier: info.tier,
      stateChannel: info.stateChannel,
      error: null,
      notice: null,
    }),
  setError: (message) =>
    set({
      phase: "error",
      error: message,
    }),
  setNotice: (notice) => set({ notice }),
  setStats: (stats) => set({ stats }),
  setAssetProgress: (assetProgress) => set({ assetProgress }),
  setSimStats: (simStats) => set({ simStats }),
  setSimTelemetry: (simTelemetry) => set({ simTelemetry }),
  setSimSession: (simSession) => set({ simSession }),
  setHudSpeed: (hudSpeedMs) => set({ hudSpeedMs }),
  setTier: (tier) => set({ tier }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setAssistsEnabled: (assistsEnabled) => set({ assistsEnabled }),
  setDebugOverlayVisible: (debugOverlayVisible) =>
    set({ debugOverlayVisible }),
  setForceVectorsVisible: (forceVectorsVisible) =>
    set({ forceVectorsVisible }),
  setRecording: (recording) => set({ recording }),
  setLastReplayResult: (lastReplayResult) => set({ lastReplayResult }),
  setGhostCandidate: (ghostCandidate) => set({ ghostCandidate }),
  setGhostPose: (ghostPoseTrack, ghostReplayResult) =>
    set({
      ghostPoseTrack,
      ghostReplayResult,
      ghostStatus: ghostPoseTrack ? "ready" : "idle",
    }),
  setGhostDelta: (ghostDeltaSeconds) => set({ ghostDeltaSeconds }),
  setGhostStatus: (ghostStatus) => set({ ghostStatus }),
}));
