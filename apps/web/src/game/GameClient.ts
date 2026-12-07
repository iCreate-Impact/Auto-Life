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
  CarSetup,
  GhostDefinition,
  GhostPoseTrack,
  InputFrame,
  QualityTier,
  SessionSnapshot,
  SimReplayRecording,
  SimReplayResult,
  SimStats,
  SimTelemetry,
  TimedSimSnapshot,
} from "@auto-life/shared";
import { SOLARIA_GP, validateGhostDefinition } from "@auto-life/shared";

import { setGameControls, type GameControls } from "./controls";
import { ghostDeltaAtPosition } from "./ghostDelta";
import {
  downloadGhostBlob,
  deleteGhost,
  exportGhostBinary,
  exportGhostJson,
  findBestGhost,
  importGhostFile,
  listGhosts,
  loadGhost,
  saveGhost,
} from "./ghostStorage";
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
  getBestGhost: () => GhostDefinition | null;
  getGhosts: () => Promise<GhostDefinition[]>;
  loadGhostById: (id: string) => Promise<void>;
  exportBestGhost: (format: "json" | "binary") => Promise<void>;
  importGhostFile: (file: File) => Promise<void>;
  startSession: (setup?: CarSetup) => void;
  pauseSession: () => void;
  resumeSession: () => void;
  restartSession: () => void;
  finishSession: () => void;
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
  private lastHudUpdateMs = 0;
  private latestRecording: SimReplayRecording | null = null;
  private bestGhost: GhostDefinition | null = null;
  private ghostPoseTrack: GhostPoseTrack | null = null;
  private ghostLapNumber: number | null = null;
  private ghostSessionPhase: SessionSnapshot["phase"] | null = null;
  private debugApi: AutoLifeDebugApi | null = null;
  private controls: GameControls | null = null;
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
    if (this.controls) {
      setGameControls(null);
      this.controls = null;
    }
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
            if (
              !this.disposed &&
              snapshot.publishedAtEpochMs - this.lastHudUpdateMs >= 33
            ) {
              this.lastHudUpdateMs = snapshot.publishedAtEpochMs;
              useGameStore.getState().setHudSpeed(snapshot.speedMs);
            }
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
            this.updateGhostDelta(session);
            if (
              this.ghostLapNumber !== session.currentLapNumber ||
              this.ghostSessionPhase !== session.phase
            ) {
              this.ghostLapNumber = session.currentLapNumber;
              this.ghostSessionPhase = session.phase;
              this.syncGhostStart();
            }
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
          onGhostCandidate: (ghost) => {
            void this.handleGhostCandidate(ghost);
          },
          onGhostPose: (ghostId, poseTrack, replay) => {
            if (this.disposed) {
              return;
            }
            if (this.bestGhost && this.bestGhost.id !== ghostId) {
              return;
            }
            this.ghostPoseTrack = poseTrack;
            this.ghostLapNumber = null;
            useGameStore.getState().setGhostPose(poseTrack, replay);
            this.syncGhostStart();
          },
          onError: (message, fatal) => {
            if (this.disposed) {
              return;
            }
            if (fatal) {
              useGameStore.getState().setError(message);
              this.host?.dispose();
              this.host = null;
            } else {
              useGameStore.getState().setNotice(message);
              if (message.startsWith("Ghost")) {
                useGameStore.getState().setGhostStatus("error");
              }
            }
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
            if (this.disposed) {
              return;
            }
            useGameStore.getState().setError(message);
            this.host?.dispose();
            this.host = null;
          },
          onAssetProgress: (progress) => {
            if (!this.disposed) {
              useGameStore.getState().setAssetProgress(progress);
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
      void this.loadBestStoredGhost();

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
    if (event.code === "Escape") {
      const session = store.simSession;
      if (session?.phase === "running" || session?.phase === "countdown") {
        event.preventDefault();
        this.sim?.pauseSession();
        return;
      }
      if (session?.phase === "paused") {
        event.preventDefault();
        this.sim?.resumeSession();
        return;
      }
    }
    if (
      event.code === "KeyR" &&
      (store.simSession?.phase === "countdown" ||
        store.simSession?.phase === "running" ||
        store.simSession?.phase === "paused")
    ) {
      // Debug recording rebuilds the simulation; never do that mid-session.
      event.preventDefault();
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

  private async loadBestStoredGhost(): Promise<void> {
    try {
      const best = await findBestGhost(SOLARIA_GP.id);
      if (!best || this.disposed) {
        return;
      }
      validateGhostDefinition(best, { track: SOLARIA_GP });
      this.bestGhost = best;
      useGameStore.getState().setGhostCandidate(best);
      useGameStore.getState().setGhostStatus("loading");
      this.sim?.loadGhost(best);
    } catch (error) {
      console.warn("[ghost] could not load the stored best ghost", error);
      useGameStore.getState().setGhostStatus("error");
    }
  }

  private async handleGhostCandidate(ghost: GhostDefinition): Promise<void> {
    if (this.disposed) {
      return;
    }
    const currentBest = this.bestGhost?.lap.lapTimeSeconds ?? Infinity;
    const candidateTime = ghost.lap.lapTimeSeconds ?? Infinity;
    if (candidateTime >= currentBest) {
      return;
    }
    try {
      await saveGhost(ghost);
      if (this.disposed) {
        return;
      }
      this.bestGhost = ghost;
      useGameStore.getState().setGhostCandidate(ghost);
      const phase = useGameStore.getState().simSession?.phase;
      if (
        phase === "countdown" ||
        phase === "running" ||
        phase === "paused"
      ) {
        // Replaying a ghost blocks the worker; never do it mid-lap. The ghost
        // is loaded at the next start/restart instead.
        useGameStore.getState().setGhostStatus("idle");
        return;
      }
      useGameStore.getState().setGhostStatus("loading");
      this.sim?.loadGhost(ghost);
    } catch (error) {
      console.warn("[ghost] could not persist the new best lap", error);
      useGameStore.getState().setGhostStatus("error");
    }
  }

  private syncGhostStart(): void {
    if (!this.ghostPoseTrack || !this.host) {
      return;
    }
    const session = useGameStore.getState().simSession;
    const snapshot = this.sim?.getLatestSnapshot() ?? null;
    if (!snapshot || !session) {
      this.host.setGhostPoseTrack(this.ghostPoseTrack, Infinity);
      return;
    }
    const running =
      (session.phase === "running" ||
        (session.phase === "paused" &&
          session.currentLapTimeSeconds > 0)) &&
      !session.currentLapInvalidReasons.includes("outLap") &&
      !session.currentLapInvalidReasons.includes("inLap");
    const startSimTimeSeconds = running
      ? snapshot.simTimeSeconds - session.currentLapTimeSeconds
      : Infinity;
    this.host.setGhostPoseTrack(
      this.ghostPoseTrack,
      startSimTimeSeconds,
    );
  }

  private updateGhostDelta(session: SessionSnapshot): void {
    if (
      !this.ghostPoseTrack ||
      session.phase !== "running" ||
      session.currentLapInvalidReasons.includes("outLap") ||
      session.currentLapInvalidReasons.includes("inLap")
    ) {
      useGameStore.getState().setGhostDelta(null);
      return;
    }
    const snapshot = this.sim?.getLatestSnapshot() ?? null;
    if (!snapshot) {
      useGameStore.getState().setGhostDelta(null);
      return;
    }
    const delta = ghostDeltaAtPosition(
      this.ghostPoseTrack,
      snapshot.position,
      session.currentLapTimeSeconds,
    );
    useGameStore.getState().setGhostDelta(delta);
  }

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
      getBestGhost: () => this.bestGhost,
      getGhosts: () => listGhosts(SOLARIA_GP.id),
      loadGhostById: async (id) => {
        const ghost = await loadGhost(id);
        if (!ghost) {
          throw new Error(`Ghost ${id} was not found.`);
        }
        validateGhostDefinition(ghost, { track: SOLARIA_GP });
        this.bestGhost = ghost;
        useGameStore.getState().setGhostCandidate(ghost);
        useGameStore.getState().setGhostStatus("loading");
        this.sim?.loadGhost(ghost);
      },
      exportBestGhost: async (format) => {
        if (!this.bestGhost) {
          throw new Error("No best ghost is loaded.");
        }
        const blob =
          format === "json"
            ? await exportGhostJson(this.bestGhost)
            : await exportGhostBinary(this.bestGhost);
        downloadGhostBlob(
          blob,
          `auto-life-${this.bestGhost.trackId}-lap${this.bestGhost.lap.lapNumber}.${format === "json" ? "json" : "alghost"}`,
        );
      },
      importGhostFile: async (file) => {
        const ghost = await importGhostFile(file);
        validateGhostDefinition(ghost, { track: SOLARIA_GP });
        await saveGhost(ghost);
        this.bestGhost = ghost;
        useGameStore.getState().setGhostCandidate(ghost);
        useGameStore.getState().setGhostStatus("loading");
        this.sim?.loadGhost(ghost);
      },
      startSession: (setup) => this.sim?.startSession(setup),
      pauseSession: () => this.sim?.pauseSession(),
      resumeSession: () => this.sim?.resumeSession(),
      restartSession: () => this.sim?.restartSession(),
      finishSession: () => this.sim?.finishSession(),
    };
    this.controls = {
      startSession: (setup) => {
        if (this.bestGhost) {
          this.sim?.loadGhost(this.bestGhost);
        }
        this.sim?.startSession(setup);
      },
      pauseSession: () => this.sim?.pauseSession(),
      resumeSession: () => this.sim?.resumeSession(),
      restartSession: () => {
        if (this.bestGhost) {
          this.sim?.loadGhost(this.bestGhost);
        }
        this.sim?.restartSession();
      },
      finishSession: () => this.sim?.finishSession(),
      setAssistsEnabled: (enabled) => {
        this.inputController?.setAssistsEnabled(enabled);
        useGameStore.getState().setAssistsEnabled(enabled);
      },
      setCameraMode: (mode) => {
        this.host?.setCameraMode(mode);
        useGameStore.getState().setCameraMode(mode);
      },
      loadGhostById: async (id) => {
        const ghost = await loadGhost(id);
        if (!ghost) {
          throw new Error(`Ghost ${id} was not found.`);
        }
        validateGhostDefinition(ghost, { track: SOLARIA_GP });
        this.bestGhost = ghost;
        useGameStore.getState().setGhostCandidate(ghost);
        useGameStore.getState().setGhostStatus("loading");
        this.sim?.loadGhost(ghost);
      },
      listGhosts: () => listGhosts(SOLARIA_GP.id),
      deleteGhostById: async (id) => {
        await deleteGhost(id);
        if (this.bestGhost?.id === id) {
          this.bestGhost = null;
          useGameStore.getState().setGhostCandidate(null);
          useGameStore.getState().setGhostPose(null, null);
          this.host?.setGhostPoseTrack(null, Infinity);
        }
      },
      importGhostFile: async (file) => {
        const ghost = await importGhostFile(file);
        validateGhostDefinition(ghost, { track: SOLARIA_GP });
        await saveGhost(ghost);
        this.bestGhost = ghost;
        useGameStore.getState().setGhostCandidate(ghost);
        useGameStore.getState().setGhostStatus("loading");
        this.sim?.loadGhost(ghost);
      },
      exportBestGhost: async (format) => {
        if (!this.bestGhost) {
          throw new Error("No best ghost is loaded.");
        }
        const blob =
          format === "json"
            ? await exportGhostJson(this.bestGhost)
            : await exportGhostBinary(this.bestGhost);
        downloadGhostBlob(
          blob,
          `auto-life-${this.bestGhost.trackId}-lap${this.bestGhost.lap.lapNumber}.${format === "json" ? "json" : "alghost"}`,
        );
      },
    };
    setGameControls(this.controls);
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
