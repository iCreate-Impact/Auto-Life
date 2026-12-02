import type {
  CameraMode,
  RenderBackend,
  RenderMode,
  RenderReadyInfo,
  RenderStats,
} from "@auto-life/engine";
import type { QualityTier } from "@auto-life/shared";
import { create } from "zustand";

export type GamePhase = "booting" | "ready" | "error";

interface GameStore {
  phase: GamePhase;
  backend: RenderBackend | null;
  renderMode: RenderMode | null;
  tier: QualityTier | null;
  cameraMode: CameraMode;
  stats: RenderStats | null;
  error: string | null;
  setBooting: () => void;
  setReady: (info: RenderReadyInfo) => void;
  setError: (message: string) => void;
  setStats: (stats: RenderStats) => void;
  setCameraMode: (mode: CameraMode) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  phase: "booting",
  backend: null,
  renderMode: null,
  tier: null,
  cameraMode: "chase",
  stats: null,
  error: null,
  setBooting: () =>
    set({
      phase: "booting",
      backend: null,
      renderMode: null,
      tier: null,
      error: null,
      stats: null,
      cameraMode: "chase",
    }),
  setReady: (info) =>
    set({
      phase: "ready",
      backend: info.backend,
      renderMode: info.mode,
      tier: info.tier,
      error: null,
    }),
  setError: (message) =>
    set({
      phase: "error",
      error: message,
    }),
  setStats: (stats) => set({ stats }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
}));
