import { getViewport, removeCanvas, type CreateRenderHostOptions, type RenderHost } from "./RenderHost";
import { createCanvas } from "./RenderHost";
import { PreviewCarStateSource } from "./previewState";
import { RenderLoop } from "./RenderLoop";
import { initSceneRenderer, type SceneRenderer } from "./SceneRenderer";
import type {
  CameraMode,
  FrameScheduler,
  RenderReadyInfo,
} from "./types";
import type { QualityTier } from "@auto-life/shared";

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

    this.loop = new RenderLoop({
      sceneRenderer,
      stateSource: new PreviewCarStateSource(),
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
      });

      const readyInfo: RenderReadyInfo = {
        backend: created.backend,
        mode: "main",
        offscreenCanvas: false,
        tier: options.tier,
        quality: created.quality,
        widthCssPx: viewport.widthCssPx,
        heightCssPx: viewport.heightCssPx,
        fallbackReason: created.fallbackReason ?? options.fallbackReason,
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
