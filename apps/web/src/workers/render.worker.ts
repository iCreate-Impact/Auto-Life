import { startRenderWorker } from "@auto-life/engine/render-worker";

import type { RenderWorkerScope } from "@auto-life/engine/render-worker";

const scope = globalThis as unknown as RenderWorkerScope;
startRenderWorker(scope);
