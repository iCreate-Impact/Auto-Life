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
  InputFrame,
  QualityTier,
  SessionSnapshot,
  SimReplayRecording,
  SimReplayResult,
  SimStats,
  SimTelemetry,
  TimedSimSnapshot,
} from "@auto-life/shared";

import {
  SimInputController,
  type SimInputDebugState,
} from "./SimInputController";
import { SimWorkerClient } from "./SimWorkerClient";
import { useGameStore } from "./store";

export interface AutoLifeDebugApi {
  getReadyInfo: () => RenderReadyInfo | null;
  getStats: () => RenderStats | null;
  getSimStats: () => SimStats | null;
  getSimSnapshot: () => TimedSimSnapshot | null;
  getSimTelemetry: () => SimTelemetry | null;
  getSession: () => SessionSnapshot | null;
  getCameraMode: () => CameraMode;
  getInputState: () => SimInputDebugState | null;
  setAssistsEnabled: (enabled: boolean) => void;
  setDebugOverlayVisible: (visible: boolean) => void;
  setForceVectorsVisible: (visible: boolean) => void;
  setQuality: (tier: QualityTier) => void;
  setSimInput: (input: Partial<InputFrame>) => void;
  startRecording: () => void;
  stopRecording: () => void;
  replayLastRecording: () => void;
  replayRecordingJson: (json: string) => void;
  getLastRecording: () => SimReplayRecording | null;
  getLastReplayResult: () => SimReplayResult | null;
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
  private inputController: SimInputController | null = null;
  private latestStats: RenderStats | null = null;
  private latestSimStats: SimStats | null = null;
  private latestRecording: SimReplayRecording | null = null;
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
    this.inputController?.dispose();
    this.inputController = null;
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
    const requestedBackend = params.get("backend");
    const backend =
      requestedBackend === "webgl2" || requestedBackend === "webgpu"
        ? requestedBackend
        : "auto";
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
          onTelemetry: (telemetry) => {
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setSimTelemetry(telemetry);
            this.host?.pushSimTelemetry(telemetry);
          },
          onSession: (session) => {
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setSimSession(session);
          },
          onRecordingStarted: () => {
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setLastReplayResult(null);
            useGameStore.getState().setRecording(true);
          },
          onRecording: (recording) => {
            if (this.disposed) {
              return;
            }
            this.latestRecording = recording;
            useGameStore.getState().setRecording(false);
            useGameStore.getState().setLastReplayResult(null);
            downloadRecording(recording);
          },
          onReplayResult: (result) => {
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setLastReplayResult(result);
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
      if (useGameStore.getState().forceVectorsVisible) {
        host.setForceVectorsVisible(true);
      }
      this.inputController = new SimInputController({
        sink: (input) => {
          sim.sendInput(input);
        },
        readSnapshot: (out) => sim.readLatestSnapshotInto(out),
        assistsEnabled: useGameStore.getState().assistsEnabled,
        onAssistsChanged: (enabled) => {
          useGameStore.getState().setAssistsEnabled(enabled);
        },
      });
      this.inputController.start();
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
    if (event.repeat) {
      return;
    }
    const store = useGameStore.getState();
    if (event.code === "F3") {
      event.preventDefault();
      store.setDebugOverlayVisible(!store.debugOverlayVisible);
      return;
    }
    if (event.code === "F5") {
      event.preventDefault();
      const visible = !store.forceVectorsVisible;
      store.setForceVectorsVisible(visible);
      this.host?.setForceVectorsVisible(visible);
      return;
    }
    if (event.code === "KeyR") {
      event.preventDefault();
      if (store.recording) {
        this.sim?.stopRecording();
      } else {
        this.sim?.startRecording();
      }
      return;
    }
    if (event.code === "KeyP") {
      event.preventDefault();
      if (this.latestRecording) {
        this.sim?.replay(this.latestRecording);
      }
      return;
    }
    if (event.code !== "KeyC") {
      return;
    }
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
      getSimTelemetry: () => useGameStore.getState().simTelemetry,
      getSession: () => useGameStore.getState().simSession,
      getCameraMode: () => useGameStore.getState().cameraMode,
      getInputState: () => this.inputController?.getDebugState() ?? null,
      setAssistsEnabled: (enabled) => {
        this.inputController?.setAssistsEnabled(enabled);
      },
      setDebugOverlayVisible: (visible) => {
        useGameStore.getState().setDebugOverlayVisible(visible);
      },
      setForceVectorsVisible: (visible) => {
        useGameStore.getState().setForceVectorsVisible(visible);
        this.host?.setForceVectorsVisible(visible);
      },
      setQuality: (tier) => {
        this.host?.setQuality(tier);
        useGameStore.getState().setTier(tier);
      },
      setSimInput: (input) => this.sim?.sendInput(input),
      startRecording: () => this.sim?.startRecording(),
      stopRecording: () => this.sim?.stopRecording(),
      replayLastRecording: () => {
        if (this.latestRecording) {
          this.sim?.replay(this.latestRecording);
        }
      },
      replayRecordingJson: (json) => {
        // JSON import is a debug/verification path; the worker validates the
        // replay schema before stepping a fresh simulation.
        this.latestRecording = JSON.parse(json) as SimReplayRecording;
        this.sim?.replay(this.latestRecording);
      },
      getLastRecording: () => this.latestRecording,
      getLastReplayResult: () =>
        useGameStore.getState().lastReplayResult,
    };
    window.__AUTO_LIFE_DEBUG__ = this.debugApi;
  }
}

function downloadRecording(recording: SimReplayRecording): void {
  const blob = new Blob([JSON.stringify(recording)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `auto-life-replay-${recording.car.id}-${recording.frames.length}-ticks.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
