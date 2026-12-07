import {
  InterpolatedSimStateSource,
  MessageSimStateInbox,
  SharedSimStateInbox,
} from "./simStateSource";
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

export function startRenderWorker(scope: RenderWorkerScope): void {
  let sceneRenderer: SceneRenderer | null = null;
  let loop: RenderLoop | null = null;
  let messageInbox: MessageSimStateInbox | null = null;
  let stateChannel: "shared" | "message" = "message";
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
            onAssetProgress: (progress) => {
              scope.postMessage({
                v: RENDER_PROTOCOL_VERSION,
                type: "render/asset-progress",
                progress,
              });
            },
          });
          sceneRenderer = result.sceneRenderer;
          stateChannel = message.stateBuffer ? "shared" : "message";

          if (message.stateBuffer) {
            const inbox = new SharedSimStateInbox(message.stateBuffer);
            messageInbox = null;
            loop = createLoop(sceneRenderer, inbox, scope, stateChannel);
          } else {
            const inbox = new MessageSimStateInbox();
            messageInbox = inbox;
            loop = createLoop(sceneRenderer, inbox, scope, stateChannel);
          }

          const info: RenderReadyInfo = {
            backend: result.backend,
            mode: "worker",
            offscreenCanvas: true,
            tier: message.tier,
            stateChannel,
            quality: result.quality,
            widthCssPx: message.widthCssPx,
            heightCssPx: message.heightCssPx,
            fallbackReason: result.fallbackReason,
            carAsset: result.carAsset,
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
      case "render/state": {
        messageInbox?.push(message.snapshot);
        break;
      }
      case "render/telemetry": {
        sceneRenderer?.setSimTelemetry(message.telemetry);
        break;
      }
      case "render/debug": {
        sceneRenderer?.setForceVectorsVisible(message.forceVectors);
        break;
      }
      case "render/ghost": {
        sceneRenderer?.setGhostPoseTrack(
          message.poseTrack,
          message.startSimTimeSeconds,
        );
        break;
      }
      case "render/dispose": {
        loop?.stop();
        loop = null;
        messageInbox = null;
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

function createLoop(
  sceneRenderer: SceneRenderer,
  inbox: SharedSimStateInbox | MessageSimStateInbox,
  scope: RenderWorkerScope,
  stateChannel: "shared" | "message",
): RenderLoop {
  return new RenderLoop({
    sceneRenderer,
    stateSource: new InterpolatedSimStateSource(inbox),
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
        message: `${messageText} (${stateChannel} state channel)`,
        fatal: true,
      });
    },
  });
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
