import {
  createRenderHost,
  detectInitialQualityTier,
  isQualityTier,
  type CameraMode,
  type RenderHost,
  type RenderReadyInfo,
  type RenderStats,
} from "@auto-life/engine";
import type {
  SimStats,
  TimedSimSnapshot,
} from "@auto-life/shared";

import { SimWorkerClient } from "./SimWorkerClient";
import { useGameStore } from "./store";

export interface AutoLifeDebugApi {
  getReadyInfo: () => RenderReadyInfo | null;
  getStats: () => RenderStats | null;
  getSimStats: () => SimStats | null;
  getSimSnapshot: () => TimedSimSnapshot | null;
  getCameraMode: () => CameraMode;
}

declare global {
  interface Window {
    __AUTO_LIFE_DEBUG__?: AutoLifeDebugApi;
  }
}

export class GameClient {
  private readonly container: HTMLElement;
  private host: RenderHost | null = null;
  private sim: SimWorkerClient | null = null;
  private latestStats: RenderStats | null = null;
  private latestSimStats: SimStats | null = null;
  private debugApi: AutoLifeDebugApi | null = null;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;
    window.addEventListener("keydown", this.handleKeyDown);
    void this.boot();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener("keydown", this.handleKeyDown);
    if (
      this.debugApi &&
      window.__AUTO_LIFE_DEBUG__ === this.debugApi
    ) {
      delete window.__AUTO_LIFE_DEBUG__;
    }
    this.debugApi = null;
    this.host?.dispose();
    this.host = null;
    this.sim?.dispose();
    this.sim = null;
  }

  private async boot(): Promise<void> {
    useGameStore.getState().setBooting();
    const params = new URLSearchParams(window.location.search);
    const requestedTier = params.get("tier");
    const tier = isQualityTier(requestedTier)
      ? requestedTier
      : detectInitialQualityTier();
    const backend = params.get("backend") === "webgl2" ? "webgl2" : "auto";
    const forceMain = params.get("render") === "main";
    const startInHood = params.get("camera") === "hood";
    const forceMessageState = params.get("state") === "messages";

    try {
      const sim = await SimWorkerClient.create({
        workerFactory: this.createSimWorker,
        forceMessageChannel: forceMessageState,
        callbacks: {
          onStats: (stats) => {
            this.latestSimStats = stats;
            if (!this.disposed) {
              useGameStore.getState().setSimStats(stats);
            }
          },
          onRenderState: (snapshot) => {
            this.host?.pushSimRenderState(snapshot);
          },
          onError: (message) => {
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setError(message);
            this.host?.dispose();
            this.host = null;
          },
        },
      });

      if (this.disposed) {
        sim.dispose();
        return;
      }
      this.sim = sim;

      const host = await createRenderHost({
        container: this.container,
        tier,
        backend,
        forceMain,
        stateBuffer: sim.stateBuffer ?? undefined,
        workerFactory: this.createRenderWorker,
        callbacks: {
          onStats: (stats) => {
            this.latestStats = stats;
            if (!this.disposed) {
              useGameStore.getState().setStats(stats);
            }
          },
          onError: (message) => {
            if (!this.disposed) {
              useGameStore.getState().setError(message);
            }
          },
        },
      });

      if (this.disposed) {
        host.dispose();
        sim.dispose();
        this.sim = null;
        return;
      }

      this.host = host;
      useGameStore.getState().setReady(host.readyInfo);
      if (startInHood) {
        host.setCameraMode("hood");
        useGameStore.getState().setCameraMode("hood");
      }

      this.installDebugApi(host.readyInfo);

      console.info("[auto-life] simulation ready", {
        channel: sim.readyInfo.channel,
        tickHz: sim.readyInfo.simTickHz,
        publishHz: sim.readyInfo.renderStateHz,
      });
      console.info("[auto-life] renderer ready", {
        backend: host.readyInfo.backend,
        mode: host.readyInfo.mode,
        tier: host.readyInfo.tier,
        stateChannel: host.readyInfo.stateChannel,
        offscreenCanvas: host.readyInfo.offscreenCanvas,
        fallbackReason: host.readyInfo.fallbackReason,
      });
    } catch (error) {
      if (this.disposed) {
        return;
      }
      const message =
        error instanceof Error ? error.message : String(error);
      console.error("[auto-life] startup failed", error);
      useGameStore.getState().setError(message);
      this.sim?.dispose();
      this.sim = null;
    }
  }

  private readonly createSimWorker = (): Worker =>
    new Worker(new URL("../workers/sim.worker.ts", import.meta.url), {
      type: "module",
      name: "auto-life-sim",
    });

  private readonly createRenderWorker = (): Worker =>
    new Worker(new URL("../workers/render.worker.ts", import.meta.url), {
      type: "module",
      name: "auto-life-render",
    });

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // Temporary direct binding. Chunk 5 routes all controls through the
    // normalized input system.
    if (event.code !== "KeyC" || event.repeat) {
      return;
    }
    const store = useGameStore.getState();
    const nextMode: CameraMode =
      store.cameraMode === "chase" ? "hood" : "chase";
    store.setCameraMode(nextMode);
    this.host?.setCameraMode(nextMode);
  };

  private installDebugApi(readyInfo: RenderReadyInfo): void {
    this.debugApi = {
      getReadyInfo: () => readyInfo,
      getStats: () => this.latestStats,
      getSimStats: () => this.latestSimStats,
      getSimSnapshot: () => this.sim?.getLatestSnapshot() ?? null,
      getCameraMode: () => useGameStore.getState().cameraMode,
    };
    window.__AUTO_LIFE_DEBUG__ = this.debugApi;
  }
}
