import { stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { formatBytes, formatCount, log } from "../lib/log.mjs";
import { inspectGlb, optimizeGlb, validateGlb } from "../lib/gltf.mjs";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "max-texture": { type: "string", default: "512" },
      validate: { type: "boolean", default: false },
    },
  });
  if (positionals.length !== 2) {
    throw new Error(
      "Usage: node scripts/optimize-glb.mjs <input.glb> <output.glb> [--max-texture 512] [--validate]",
    );
  }
  const [inputPath, outputPath] = positionals;
  const maxTextureSize = Number.parseInt(values["max-texture"], 10);
  if (!Number.isInteger(maxTextureSize) || maxTextureSize < 64) {
    throw new Error("--max-texture must be an integer >= 64.");
  }

  log.step(`Optimizing ${path.basename(inputPath)}`);
  await optimizeGlb({ inputPath, outputPath, maxTextureSize });
  const inputStat = await stat(inputPath);
  const outputStat = await stat(outputPath);
  const info = await inspectGlb(outputPath);
  log.ok(
    `${formatBytes(inputStat.size)} -> ${formatBytes(outputStat.size)}; ` +
      `${formatCount(info.triangles)} triangles, ${info.drawCalls} draw calls`,
  );
  log.info(`extensions: ${info.extensionsUsed.join(", ") || "none"}`);

  if (values.validate) {
    const report = await validateGlb(outputPath);
    const errors = report.issues.numErrors ?? 0;
    const warnings = report.issues.numWarnings ?? 0;
    if (errors > 0) {
      throw new Error(
        `Khronos glTF Validator reported ${errors} errors and ${warnings} warnings.`,
      );
    }
    log.ok(`Khronos glTF Validator: 0 errors, ${warnings} warnings`);
  }
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
