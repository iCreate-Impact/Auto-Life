import { PreviewCarStateSource } from "./previewState";
import {
  RENDER_PROTOCOL_VERSION,
  type MainToRenderMessage,
  type RenderWorkerScope,
} from "./protocol";
import { RenderLoop } from "./RenderLoop";
import {
  initSceneRenderer,
  type SceneRenderer,
} from "./SceneRenderer";
import type {
  FrameScheduler,
  RenderReadyInfo,
} from "./types";

export type { RenderWorkerScope } from "./protocol";

/**
 * Worker entry. The simulation state channel (SAB or transferable buffer)
 * replaces PreviewCarStateSource in chunk 3.
 */
export function startRenderWorker(scope: RenderWorkerScope): void {
  let sceneRenderer: SceneRenderer | null = null;
  let loop: RenderLoop | null = null;
  let starting = false;

  const handleMessage = async (
    message: MainToRenderMessage,
  ): Promise<void> => {
    switch (message.type) {
      case "render/init": {
        if (starting || sceneRenderer) {
          return;
        }
        starting = true;

        try {
          const result = await initSceneRenderer({
            canvas: message.canvas,
            widthCssPx: message.widthCssPx,
            heightCssPx: message.heightCssPx,
            dpr: message.dpr,
            tier: message.tier,
            backend: message.backend,
          });
          sceneRenderer = result.sceneRenderer;

          loop = new RenderLoop({
            sceneRenderer,
            stateSource: new PreviewCarStateSource(),
            scheduler: createScheduler(scope),
            onStats: (stats) => {
              scope.postMessage({
                v: RENDER_PROTOCOL_VERSION,
                type: "render/stats",
                stats,
              });
            },
            onError: (messageText) => {
              scope.postMessage({
                v: RENDER_PROTOCOL_VERSION,
                type: "render/error",
                message: messageText,
                fatal: true,
              });
              loop?.stop();
            },
          });

          const info: RenderReadyInfo = {
            backend: result.backend,
            mode: "worker",
            offscreenCanvas: true,
            tier: message.tier,
            quality: result.quality,
            widthCssPx: message.widthCssPx,
            heightCssPx: message.heightCssPx,
            fallbackReason: result.fallbackReason,
          };
          scope.postMessage({
            v: RENDER_PROTOCOL_VERSION,
            type: "render/ready",
            info,
          });
          loop.start();
        } catch (error) {
          scope.postMessage({
            v: RENDER_PROTOCOL_VERSION,
            type: "render/error",
            message: toErrorMessage(error),
            fatal: true,
          });
        }
        break;
      }
      case "render/resize": {
        sceneRenderer?.setViewport(
          message.widthCssPx,
          message.heightCssPx,
          message.dpr,
        );
        break;
      }
      case "render/quality": {
        sceneRenderer?.setQuality(message.tier);
        break;
      }
      case "render/camera": {
        sceneRenderer?.setCameraMode(message.mode);
        break;
      }
      case "render/dispose": {
        loop?.stop();
        loop = null;
        if (sceneRenderer) {
          await sceneRenderer.dispose();
          sceneRenderer = null;
        }
        scope.close?.();
        break;
      }
      default: {
        break;
      }
    }
  };

  scope.onmessage = (event): void => {
    void handleMessage(event.data);
  };
}

function createScheduler(scope: RenderWorkerScope): FrameScheduler {
  const requestAnimationFrame = scope.requestAnimationFrame?.bind(scope);
  const cancelAnimationFrame = scope.cancelAnimationFrame?.bind(scope);

  if (requestAnimationFrame && cancelAnimationFrame) {
    return {
      request: requestAnimationFrame,
      cancel: cancelAnimationFrame,
    };
  }

  let timerHandle: number | null = null;
  return {
    request: (callback) => {
      timerHandle = scope.setTimeout(() => {
        timerHandle = null;
        callback(performance.now());
      }, 16);
      return 1;
    },
    cancel: () => {
      if (timerHandle !== null) {
        scope.clearTimeout(timerHandle);
        timerHandle = null;
      }
    },
  };
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
