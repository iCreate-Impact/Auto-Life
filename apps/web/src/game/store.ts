import type {
  CameraMode,
  RenderBackend,
  RenderMode,
  RenderReadyInfo,
  RenderStats,
} from "@auto-life/engine";
import type {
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
  backend: RenderBackend | null;
  renderMode: RenderMode | null;
  tier: QualityTier | null;
  stateChannel: SimStateChannel | null;
  cameraMode: CameraMode;
  assistsEnabled: boolean;
  stats: RenderStats | null;
  simStats: SimStats | null;
  simTelemetry: SimTelemetry | null;
  simSession: SessionSnapshot | null;
  debugOverlayVisible: boolean;
  forceVectorsVisible: boolean;
  recording: boolean;
  lastReplayResult: SimReplayResult | null;
  error: string | null;
  setBooting: () => void;
  setReady: (info: RenderReadyInfo) => void;
  setError: (message: string) => void;
  setStats: (stats: RenderStats) => void;
  setSimStats: (stats: SimStats) => void;
  setSimTelemetry: (telemetry: SimTelemetry) => void;
  setSimSession: (session: SessionSnapshot) => void;
  setTier: (tier: QualityTier) => void;
  setCameraMode: (mode: CameraMode) => void;
  setAssistsEnabled: (enabled: boolean) => void;
  setDebugOverlayVisible: (visible: boolean) => void;
  setForceVectorsVisible: (visible: boolean) => void;
  setRecording: (recording: boolean) => void;
  setLastReplayResult: (result: SimReplayResult | null) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  phase: "booting",
  backend: null,
  renderMode: null,
  tier: null,
  stateChannel: null,
  cameraMode: "chase",
  assistsEnabled: true,
  stats: null,
  simStats: null,
  simTelemetry: null,
  simSession: null,
  debugOverlayVisible: false,
  forceVectorsVisible: false,
  recording: false,
  lastReplayResult: null,
  error: null,
  setBooting: () =>
    set({
      phase: "booting",
      backend: null,
      renderMode: null,
      tier: null,
      stateChannel: null,
      error: null,
      stats: null,
      simStats: null,
      simTelemetry: null,
      simSession: null,
      debugOverlayVisible: false,
      forceVectorsVisible: false,
      recording: false,
      lastReplayResult: null,
      cameraMode: "chase",
      assistsEnabled: true,
    }),
  setReady: (info) =>
    set({
      phase: "ready",
      backend: info.backend,
      renderMode: info.mode,
      tier: info.tier,
      stateChannel: info.stateChannel,
      error: null,
    }),
  setError: (message) =>
    set({
      phase: "error",
      error: message,
    }),
  setStats: (stats) => set({ stats }),
  setSimStats: (simStats) => set({ simStats }),
  setSimTelemetry: (simTelemetry) => set({ simTelemetry }),
  setSimSession: (simSession) => set({ simSession }),
  setTier: (tier) => set({ tier }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setAssistsEnabled: (assistsEnabled) => set({ assistsEnabled }),
  setDebugOverlayVisible: (debugOverlayVisible) =>
    set({ debugOverlayVisible }),
  setForceVectorsVisible: (forceVectorsVisible) =>
    set({ forceVectorsVisible }),
  setRecording: (recording) => set({ recording }),
  setLastReplayResult: (lastReplayResult) => set({ lastReplayResult }),
}));
