import { MainThreadRenderHost } from "./MainThreadRenderHost";
import type { CreateRenderHostOptions, RenderHost } from "./RenderHost";
import { WorkerRenderHost } from "./WorkerRenderHost";

export async function createRenderHost(
  options: CreateRenderHostOptions,
): Promise<RenderHost> {
  if (canUseWorker(options)) {
    try {
      return await WorkerRenderHost.create(options);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(
        "[auto-life] Render worker unavailable; falling back to main thread.",
        error,
      );
      return MainThreadRenderHost.create({
        ...options,
        fallbackReason: `Render worker failed: ${reason}`,
      });
    }
  }

  const reason = options.forceMain
    ? "Worker rendering disabled by URL (?render=main)."
    : "OffscreenCanvas or Worker unavailable.";
  return MainThreadRenderHost.create({
    ...options,
    fallbackReason: reason,
  });
}

function canUseWorker(options: CreateRenderHostOptions): boolean {
  return (
    !options.forceMain &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof Worker !== "undefined" &&
    typeof options.workerFactory === "function"
  );
}
