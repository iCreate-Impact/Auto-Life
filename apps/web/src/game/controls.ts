import type { CarSetup, GhostDefinition } from "@auto-life/shared";

export interface GameControls {
  startSession: (setup?: CarSetup) => void;
  pauseSession: () => void;
  resumeSession: () => void;
  restartSession: () => void;
  finishSession: () => void;
  setAssistsEnabled: (enabled: boolean) => void;
  setCameraMode: (mode: "chase" | "hood") => void;
  loadGhostById: (id: string) => Promise<void>;
  listGhosts: () => Promise<GhostDefinition[]>;
  deleteGhostById: (id: string) => Promise<void>;
  importGhostFile: (file: File) => Promise<void>;
  exportBestGhost: (format: "json" | "binary") => Promise<void>;
}

let controls: GameControls | null = null;

export function setGameControls(next: GameControls | null): void {
  controls = next;
}

export function getGameControls(): GameControls | null {
  return controls;
}
