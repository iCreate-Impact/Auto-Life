import {
  copyTimedSimSnapshot,
  createSimRenderStateBuffer,
  createTimedSimSnapshot,
  sanitizeInputFrame,
  SIM_PROTOCOL_VERSION,
  SimRenderStateReader,
  type CarSetup,
  type GhostDefinition,
  type GhostPoseTrack,
  type InputFrame,
  type MainToSimMessage,
  type SessionSnapshot,
  type SimReadyInfo,
  type SimReplayRecording,
  type SimReplayResult,
  type SimStats,
  type SimTelemetry,
  type SimToMainMessage,
  type TimedSimSnapshot,
} from "@auto-life/shared";

const READY_TIMEOUT_MS = 10_000;

export interface SimWorkerClientCallbacks {
  onStats: (stats: SimStats) => void;
  onRenderState: (snapshot: TimedSimSnapshot) => void;
  onTelemetry?: (telemetry: SimTelemetry) => void;
  onSession?: (session: SessionSnapshot) => void;
  onRecordingStarted?: () => void;
  onRecording?: (recording: SimReplayRecording) => void;
  onReplayResult?: (result: SimReplayResult) => void;
  onGhostCandidate?: (ghost: GhostDefinition) => void;
  onGhostPose?: (
    ghostId: string,
    poseTrack: GhostPoseTrack,
    replay: SimReplayResult,
  ) => void;
  onError: (message: string, fatal: boolean) => void;
}

export interface CreateSimWorkerClientOptions {
  workerFactory: () => Worker;
  forceMessageChannel: boolean;
  callbacks: SimWorkerClientCallbacks;
}

export class SimWorkerClient {
  readonly stateBuffer: SharedArrayBuffer | null;
  readyInfo!: SimReadyInfo;

  private readonly worker: Worker;
  private readonly callbacks: SimWorkerClientCallbacks;
  private readonly reader: SimRenderStateReader | null;
  private readonly latestSnapshot = createTimedSimSnapshot();
  private timeoutHandle: number | null = null;
  private ready = false;
  private disposed = false;
  private hasSnapshot = false;
  private inputSequence = 0;
  private resolveReady: (info: SimReadyInfo) => void = () => undefined;
  private rejectReady: (error: Error) => void = () => undefined;

  private constructor(
    options: CreateSimWorkerClientOptions,
    worker: Worker,
    stateBuffer: SharedArrayBuffer | null,
  ) {
    this.worker = worker;
    this.callbacks = options.callbacks;
    this.stateBuffer = stateBuffer;
    this.reader =
      stateBuffer !== null
        ? new SimRenderStateReader(stateBuffer)
        : null;
  }

  static async create(
    options: CreateSimWorkerClientOptions,
  ): Promise<SimWorkerClient> {
    const worker = options.workerFactory();
    const stateBuffer = options.forceMessageChannel
      ? null
      : tryCreateStateBuffer();
    const client = new SimWorkerClient(options, worker, stateBuffer);

    try {
      await client.initialize();
      return client;
    } catch (error) {
      client.dispose();
      throw error;
    }
  }

  sendInput(input: Partial<InputFrame>): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.inputSequence += 1;
    const frame = sanitizeInputFrame(input, this.inputSequence);
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/input",
      input: frame,
    } satisfies MainToSimMessage);
  }

  startRecording(): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/record-start",
    } satisfies MainToSimMessage);
  }

  stopRecording(): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/record-stop",
    } satisfies MainToSimMessage);
  }

  replay(recording: SimReplayRecording): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/replay",
      recording,
    } satisfies MainToSimMessage);
  }

  loadGhost(ghost: GhostDefinition): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/ghost-load",
      ghost,
    } satisfies MainToSimMessage);
  }

  startSession(setup?: CarSetup): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/session-start",
      ...(setup ? { setup } : {}),
    } satisfies MainToSimMessage);
  }

  pauseSession(): void {
    this.postSessionControl("sim/pause");
  }

  resumeSession(): void {
    this.postSessionControl("sim/resume");
  }

  restartSession(): void {
    this.postSessionControl("sim/restart");
  }

  finishSession(): void {
    this.postSessionControl("sim/session-finish");
  }

  private postSessionControl(
    type:
      | "sim/pause"
      | "sim/resume"
      | "sim/restart"
      | "sim/session-finish",
  ): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type,
    } satisfies MainToSimMessage);
  }

  /**
   * Reads the newest snapshot into a caller-owned object. Works for both the
   * shared-memory and postMessage channels.
   */
  readLatestSnapshotInto(out: TimedSimSnapshot): boolean {
    if (this.reader) {
      const read = this.reader.read(out);
      if (read) {
        this.hasSnapshot = true;
      }
      return read;
    }
    if (!this.hasSnapshot) {
      return false;
    }
    copyTimedSimSnapshot(out, this.latestSnapshot);
    return true;
  }

  /** Debug-only copy of the newest snapshot. */
  getLatestSnapshot(): TimedSimSnapshot | null {
    const copy = createTimedSimSnapshot();
    return this.readLatestSnapshotInto(copy) ? copy : null;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    if (this.timeoutHandle !== null) {
      window.clearTimeout(this.timeoutHandle);
      this.timeoutHandle = null;
    }
    if (!this.ready) {
      this.rejectReady(
        new Error("Simulation worker was disposed before it became ready."),
      );
    }
    this.ready = false;

    try {
      this.worker.postMessage({
        v: SIM_PROTOCOL_VERSION,
        type: "sim/dispose",
      } satisfies MainToSimMessage);
    } catch {
      // The worker may already be gone.
    }
    this.worker.terminate();
  }

  private initialize(): Promise<void> {
    const readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = (info) => {
        this.readyInfo = info;
        this.ready = true;
        resolve();
      };
      this.rejectReady = reject;
    });

    this.worker.onmessage = (
      event: MessageEvent<SimToMainMessage>,
    ): void => {
      this.handleMessage(event.data);
    };
    this.worker.onerror = (event): void => {
      this.fail(
        new Error(event.message || "Simulation worker crashed."),
      );
    };

    this.timeoutHandle = window.setTimeout(() => {
      this.fail(new Error("Simulation worker startup timed out."));
    }, READY_TIMEOUT_MS);

    this.worker.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/init",
      stateBuffer: this.stateBuffer,
    } satisfies MainToSimMessage);

    return readyPromise;
  }

  private handleMessage(message: SimToMainMessage): void {
    if (this.disposed) {
      return;
    }

    switch (message.type) {
      case "sim/ready": {
        if (this.ready) {
          return;
        }
        const expectedChannel = this.stateBuffer ? "shared" : "message";
        if (message.info.channel !== expectedChannel) {
          this.fail(
            new Error(
              `Simulation state channel mismatch: expected ${expectedChannel}, got ${message.info.channel}.`,
            ),
          );
          return;
        }
        if (this.timeoutHandle !== null) {
          window.clearTimeout(this.timeoutHandle);
          this.timeoutHandle = null;
        }
        this.resolveReady(message.info);
        break;
      }
      case "sim/stats": {
        if (this.ready) {
          this.callbacks.onStats(message.stats);
        }
        break;
      }
      case "sim/render-state": {
        if (this.ready) {
          if (!this.reader) {
            copyTimedSimSnapshot(this.latestSnapshot, message.snapshot);
            this.hasSnapshot = true;
          }
          this.callbacks.onRenderState(message.snapshot);
        }
        break;
      }
      case "sim/telemetry": {
        if (this.ready) {
          this.callbacks.onTelemetry?.(message.telemetry);
        }
        break;
      }
      case "sim/session": {
        if (this.ready) {
          this.callbacks.onSession?.(message.session);
        }
        break;
      }
      case "sim/recording-started": {
        if (this.ready) {
          this.callbacks.onRecordingStarted?.();
        }
        break;
      }
      case "sim/recording": {
        if (this.ready) {
          this.callbacks.onRecording?.(message.recording);
        }
        break;
      }
      case "sim/replay-result": {
        if (this.ready) {
          this.callbacks.onReplayResult?.(message.result);
        }
        break;
      }
      case "sim/ghost-candidate": {
        if (this.ready) {
          this.callbacks.onGhostCandidate?.(message.ghost);
        }
        break;
      }
      case "sim/ghost-pose": {
        if (this.ready) {
          this.callbacks.onGhostPose?.(
            message.ghostId,
            message.poseTrack,
            message.replay,
          );
        }
        break;
      }
      case "sim/error": {
        if (!this.ready) {
          this.fail(new Error(message.message));
        } else {
          this.callbacks.onError(message.message, message.fatal);
          if (message.fatal) {
            this.dispose();
          }
        }
        break;
      }
      default: {
        break;
      }
    }
  }

  private fail(error: Error): void {
    if (this.disposed) {
      return;
    }
    if (this.ready) {
      this.callbacks.onError(error.message, true);
    } else {
      this.rejectReady(error);
    }
    this.dispose();
  }
}

function tryCreateStateBuffer(): SharedArrayBuffer | null {
  if (
    typeof SharedArrayBuffer === "undefined" ||
    globalThis.crossOriginIsolated !== true
  ) {
    return null;
  }
  try {
    return createSimRenderStateBuffer();
  } catch {
    return null;
  }
}
