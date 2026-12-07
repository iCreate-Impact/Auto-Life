import {
  RENDER_PROTOCOL_VERSION,
  type MainToRenderMessage,
  type RenderToMainMessage,
} from "./protocol";
import {
  createCanvas,
  getViewport,
  removeCanvas,
  type CreateRenderHostOptions,
  type RenderHost,
} from "./RenderHost";
import type {
  GhostPoseTrack,
  QualityTier,
  SimTelemetry,
  TimedSimSnapshot,
} from "@auto-life/shared";

import type {
  CameraMode,
  RenderReadyInfo,
} from "./types";

const READY_TIMEOUT_MS = 12_000;

export class WorkerRenderHost implements RenderHost {
  readonly mode = "worker" as const;
  readyInfo!: RenderReadyInfo;

  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly worker: Worker;
  private readonly options: CreateRenderHostOptions;
  private resizeObserver: ResizeObserver | null = null;
  private timeoutHandle: number | null = null;
  private ready = false;
  private disposed = false;
  private resolveReady: (info: RenderReadyInfo) => void = () => undefined;
  private rejectReady: (error: Error) => void = () => undefined;

  private constructor(
    options: CreateRenderHostOptions,
    canvas: HTMLCanvasElement,
    worker: Worker,
  ) {
    this.options = options;
    this.container = options.container;
    this.canvas = canvas;
    this.worker = worker;
  }

  static async create(
    options: CreateRenderHostOptions,
  ): Promise<WorkerRenderHost> {
    if (!options.workerFactory) {
      throw new Error("No render worker factory was supplied.");
    }

    const worker = options.workerFactory();
    const canvas = createCanvas(options.container);
    const host = new WorkerRenderHost(options, canvas, worker);

    try {
      await host.initialize();
      return host;
    } catch (error) {
      host.dispose();
      throw error;
    }
  }

  setCameraMode(mode: CameraMode): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/camera",
      mode,
    } satisfies MainToRenderMessage);
  }

  setQuality(tier: QualityTier): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/quality",
      tier,
    } satisfies MainToRenderMessage);
  }

  setForceVectorsVisible(visible: boolean): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/debug",
      forceVectors: visible,
    } satisfies MainToRenderMessage);
  }

  setGhostPoseTrack(
    poseTrack: GhostPoseTrack | null,
    startSimTimeSeconds: number,
  ): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/ghost",
      poseTrack,
      startSimTimeSeconds,
    } satisfies MainToRenderMessage);
  }

  pushSimRenderState(snapshot: TimedSimSnapshot): void {
    if (
      !this.ready ||
      this.disposed ||
      this.options.stateBuffer !== undefined
    ) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/state",
      snapshot,
    } satisfies MainToRenderMessage);
  }

  pushSimTelemetry(telemetry: SimTelemetry): void {
    if (!this.ready || this.disposed) {
      return;
    }
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/telemetry",
      telemetry,
    } satisfies MainToRenderMessage);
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
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.handleResize);

    if (!this.ready) {
      this.rejectReady(
        new Error("Render worker was disposed before it became ready."),
      );
    }
    this.ready = false;

    try {
      this.worker.postMessage({
        v: RENDER_PROTOCOL_VERSION,
        type: "render/dispose",
      } satisfies MainToRenderMessage);
    } catch {
      // The worker may already be gone.
    }
    this.worker.terminate();
    removeCanvas(this.canvas);
  }

  private initialize(): Promise<void> {
    const viewport = getViewport(this.container);
    const offscreen = this.canvas.transferControlToOffscreen();

    this.worker.onmessage = (
      event: MessageEvent<RenderToMainMessage>,
    ): void => {
      this.handleMessage(event.data);
    };
    this.worker.onerror = (event): void => {
      this.fail(new Error(event.message || "Render worker crashed."));
    };

    const readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = (info) => {
        this.readyInfo = info;
        this.ready = true;
        resolve();
      };
      this.rejectReady = reject;
    });

    this.timeoutHandle = window.setTimeout(() => {
      this.fail(new Error("Render worker startup timed out."));
    }, READY_TIMEOUT_MS);

    this.worker.postMessage(
      {
        v: RENDER_PROTOCOL_VERSION,
        type: "render/init",
        canvas: offscreen,
        widthCssPx: viewport.widthCssPx,
        heightCssPx: viewport.heightCssPx,
        dpr: viewport.dpr,
        tier: this.options.tier,
        backend: this.options.backend,
        stateBuffer: this.options.stateBuffer,
      } satisfies MainToRenderMessage,
      [offscreen],
    );

    return readyPromise;
  }

  private handleMessage(message: RenderToMainMessage): void {
    if (this.disposed) {
      return;
    }

    switch (message.type) {
      case "render/ready": {
        if (this.timeoutHandle !== null) {
          window.clearTimeout(this.timeoutHandle);
          this.timeoutHandle = null;
        }
        this.resolveReady(message.info);
        this.attachResizeHandling();
        break;
      }
      case "render/asset-progress": {
        this.options.callbacks.onAssetProgress?.(message.progress);
        break;
      }
      case "render/stats": {
        if (this.ready) {
          this.options.callbacks.onStats(message.stats);
        }
        break;
      }
      case "render/error": {
        if (!this.ready) {
          this.fail(new Error(message.message));
        } else {
          this.options.callbacks.onError(message.message);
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

  private attachResizeHandling(): void {
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener("resize", this.handleResize);
  }

  private readonly handleResize = (): void => {
    if (!this.ready || this.disposed) {
      return;
    }
    const viewport = getViewport(this.container);
    this.readyInfo.widthCssPx = viewport.widthCssPx;
    this.readyInfo.heightCssPx = viewport.heightCssPx;
    this.worker.postMessage({
      v: RENDER_PROTOCOL_VERSION,
      type: "render/resize",
      widthCssPx: viewport.widthCssPx,
      heightCssPx: viewport.heightCssPx,
      dpr: viewport.dpr,
    } satisfies MainToRenderMessage);
  };

  private fail(error: Error): void {
    if (this.disposed) {
      return;
    }
    if (this.ready) {
      this.options.callbacks.onError(error.message);
      this.dispose();
      return;
    }
    this.rejectReady(error);
    this.dispose();
  }
}
