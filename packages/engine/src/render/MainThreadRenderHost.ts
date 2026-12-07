import type {
  GhostPoseTrack,
  QualityTier,
  SimTelemetry,
  TimedSimSnapshot,
} from "@auto-life/shared";

import {
  getViewport,
  removeCanvas,
  type CreateRenderHostOptions,
  type RenderHost,
} from "./RenderHost";
import { createCanvas } from "./RenderHost";
import {
  InterpolatedSimStateSource,
  MessageSimStateInbox,
  SharedSimStateInbox,
  type PushableSimSnapshotInbox,
} from "./simStateSource";
import { RenderLoop } from "./RenderLoop";
import { initSceneRenderer, type SceneRenderer } from "./SceneRenderer";
import type {
  CameraMode,
  FrameScheduler,
  RenderReadyInfo,
} from "./types";

const MAIN_THREAD_SCHEDULER: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export class MainThreadRenderHost implements RenderHost {
  readonly mode = "main" as const;
  readonly readyInfo: RenderReadyInfo;

  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly sceneRenderer: SceneRenderer;
  private readonly loop: RenderLoop;
  private readonly pushInbox: PushableSimSnapshotInbox | null;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  private constructor(
    options: CreateRenderHostOptions,
    canvas: HTMLCanvasElement,
    sceneRenderer: SceneRenderer,
    readyInfo: RenderReadyInfo,
  ) {
    this.container = options.container;
    this.canvas = canvas;
    this.sceneRenderer = sceneRenderer;
    this.readyInfo = readyInfo;

    let inbox: SharedSimStateInbox | MessageSimStateInbox;
    if (options.stateBuffer !== undefined) {
      inbox = new SharedSimStateInbox(options.stateBuffer);
      this.pushInbox = null;
    } else {
      const messageInbox = new MessageSimStateInbox();
      inbox = messageInbox;
      this.pushInbox = messageInbox;
    }

    this.loop = new RenderLoop({
      sceneRenderer,
      stateSource: new InterpolatedSimStateSource(inbox),
      scheduler: MAIN_THREAD_SCHEDULER,
      onStats: options.callbacks.onStats,
      onError: options.callbacks.onError,
    });
  }

  static async create(
    options: CreateRenderHostOptions,
  ): Promise<MainThreadRenderHost> {
    const canvas = createCanvas(options.container);
    const viewport = getViewport(options.container);

    try {
      const created = await initSceneRenderer({
        canvas,
        widthCssPx: viewport.widthCssPx,
        heightCssPx: viewport.heightCssPx,
        dpr: viewport.dpr,
        tier: options.tier,
        backend: options.backend,
        onAssetProgress: options.callbacks.onAssetProgress,
      });

      const stateChannel = options.stateBuffer ? "shared" : "message";
      const readyInfo: RenderReadyInfo = {
        backend: created.backend,
        mode: "main",
        offscreenCanvas: false,
        tier: options.tier,
        stateChannel,
        quality: created.quality,
        widthCssPx: viewport.widthCssPx,
        heightCssPx: viewport.heightCssPx,
        fallbackReason: created.fallbackReason ?? options.fallbackReason,
        carAsset: created.carAsset,
      };

      const host = new MainThreadRenderHost(
        options,
        canvas,
        created.sceneRenderer,
        readyInfo,
      );
      host.start();
      return host;
    } catch (error) {
      removeCanvas(canvas);
      throw error;
    }
  }

  setCameraMode(mode: CameraMode): void {
    if (!this.disposed) {
      this.sceneRenderer.setCameraMode(mode);
    }
  }

  setQuality(tier: QualityTier): void {
    if (!this.disposed) {
      this.sceneRenderer.setQuality(tier);
    }
  }

  setForceVectorsVisible(visible: boolean): void {
    if (!this.disposed) {
      this.sceneRenderer.setForceVectorsVisible(visible);
    }
  }

  setGhostPoseTrack(
    poseTrack: GhostPoseTrack | null,
    startSimTimeSeconds: number,
  ): void {
    if (!this.disposed) {
      this.sceneRenderer.setGhostPoseTrack(
        poseTrack,
        startSimTimeSeconds,
      );
    }
  }

  pushSimRenderState(snapshot: TimedSimSnapshot): void {
    this.pushInbox?.push(snapshot);
  }

  pushSimTelemetry(telemetry: SimTelemetry): void {
    if (!this.disposed) {
      this.sceneRenderer.setSimTelemetry(telemetry);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.loop.stop();
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.handleResize);
    removeCanvas(this.canvas);
    void this.sceneRenderer.dispose();
  }

  private start(): void {
    this.loop.start();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener("resize", this.handleResize);
  }

  private readonly handleResize = (): void => {
    if (this.disposed) {
      return;
    }
    const viewport = getViewport(this.container);
    this.readyInfo.widthCssPx = viewport.widthCssPx;
    this.readyInfo.heightCssPx = viewport.heightCssPx;
    this.sceneRenderer.setViewport(
      viewport.widthCssPx,
      viewport.heightCssPx,
      viewport.dpr,
    );
  };
}
