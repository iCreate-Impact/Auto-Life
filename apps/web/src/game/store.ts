import type {
  CameraMode,
  RenderBackend,
  RenderMode,
  RenderReadyInfo,
  RenderStats,
} from "@auto-life/engine";
import type {
  QualityTier,
  SimStateChannel,
  SimStats,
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
  stats: RenderStats | null;
  simStats: SimStats | null;
  error: string | null;
  setBooting: () => void;
  setReady: (info: RenderReadyInfo) => void;
  setError: (message: string) => void;
  setStats: (stats: RenderStats) => void;
  setSimStats: (stats: SimStats) => void;
  setCameraMode: (mode: CameraMode) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  phase: "booting",
  backend: null,
  renderMode: null,
  tier: null,
  stateChannel: null,
  cameraMode: "chase",
  stats: null,
  simStats: null,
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
      cameraMode: "chase",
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
  setCameraMode: (cameraMode) => set({ cameraMode }),
}));
