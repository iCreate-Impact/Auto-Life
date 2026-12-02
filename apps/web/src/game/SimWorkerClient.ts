import {
  copyTimedSimSnapshot,
  createSimRenderStateBuffer,
  createTimedSimSnapshot,
  SIM_PROTOCOL_VERSION,
  SimRenderStateReader,
  type MainToSimMessage,
  type SimReadyInfo,
  type SimStats,
  type SimToMainMessage,
  type TimedSimSnapshot,
} from "@auto-life/shared";

const READY_TIMEOUT_MS = 10_000;

export interface SimWorkerClientCallbacks {
  onStats: (stats: SimStats) => void;
  onRenderState: (snapshot: TimedSimSnapshot) => void;
  onError: (message: string) => void;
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

  /** Debug-only copy of the newest shared-memory snapshot. */
  getLatestSnapshot(): TimedSimSnapshot | null {
    if (!this.reader) {
      return null;
    }
    if (!this.reader.read(this.latestSnapshot)) {
      return null;
    }
    const copy = createTimedSimSnapshot();
    copyTimedSimSnapshot(copy, this.latestSnapshot);
    return copy;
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
          this.callbacks.onRenderState(message.snapshot);
        }
        break;
      }
      case "sim/error": {
        if (!this.ready) {
          this.fail(new Error(message.message));
        } else {
          this.callbacks.onError(message.message);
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
      this.callbacks.onError(error.message);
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
