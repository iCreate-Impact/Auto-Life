import process from "node:process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { log } from "../lib/log.mjs";
import { runBuildManifest } from "./build-manifest.mjs";

const STAGES = new Set(["manifest", "cars", "tracks", "audio", "ui"]);

async function main() {
  const { values } = parseArgs({
    options: {
      only: { type: "string", default: "manifest" },
      check: { type: "boolean", default: false },
    },
  });
  const stage = values.only;
  if (!STAGES.has(stage)) {
    throw new Error(`Unknown stage: ${stage}. Use ${[...STAGES].join(", ")}.`);
  }
  log.step(`Asset build stage: ${stage}`);
  if (stage === "manifest") {
    await runBuildManifest({ check: values.check });
    return;
  }
  throw new Error(
    `Stage ${stage} is not implemented in C1. Use assets:poc-ktx2 for the KTX2 proof.`,
  );
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
