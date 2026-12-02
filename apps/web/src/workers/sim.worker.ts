import type { SimWorkerScope } from "@auto-life/shared";

import { startSimWorker } from "./simRuntime";

const scope = globalThis as unknown as SimWorkerScope;
startSimWorker(scope);
