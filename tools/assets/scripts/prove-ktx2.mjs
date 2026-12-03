import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { performance } from "node:perf_hooks";

import { isMainModule } from "../lib/cli.mjs";
import { validateGlbAsset } from "../lib/glb-asset-validation.mjs";
import { sha256Bytes, sha256File } from "../lib/hash.mjs";
import {
  hasExtension,
  inspectGlb,
  optimizeGlb,
  validateGlb,
} from "../lib/gltf.mjs";
import {
  buildProofGlb,
  createAsphaltPng,
  extractKtx2,
  runKtxValidator,
  TEXTURE_SIZE,
} from "../lib/ktx2-proof.mjs";
import { formatBytes, formatCount, log } from "../lib/log.mjs";
import { isBasisUniversal, parseKtx2Header } from "../lib/ktx2.mjs";
import { workRoot } from "../lib/paths.mjs";

async function main() {
  const started = performance.now();
  const proofDir = path.join(workRoot, "ktx2-poc");
  await mkdir(proofDir, { recursive: true });
  const pngPath = path.join(proofDir, "asphalt-poc.png");
  const inputPath = path.join(proofDir, "asphalt-poc-input.glb");
  const outputPath = path.join(proofDir, "asphalt-poc-optimized.glb");
  const ktx2Path = path.join(proofDir, "asphalt-poc.ktx2");

  log.step("Generating a real 512x512 asphalt texture");
  const png = await createAsphaltPng(pngPath);
  log.ok(
    `${formatBytes(png.bytes)} PNG, ${png.width}x${png.height}, ${formatCount(
      png.texels,
    )} texels`,
  );

  log.step("Building a textured proof GLB");
  const source = await buildProofGlb(inputPath, pngPath);
  log.ok(
    `${formatCount(source.triangles)} triangles, ${formatCount(source.vertices)} vertices`,
  );

  log.step("Optimizing to meshopt + KTX2");
  await optimizeGlb({ inputPath, outputPath, maxTextureSize: TEXTURE_SIZE });
  const outputStat = await stat(outputPath);
  const info = await inspectGlb(outputPath);
  log.ok(
    `${formatBytes(outputStat.size)} GLB, ${formatCount(info.triangles)} triangles, ${info.drawCalls} draw calls`,
  );
  log.info(`extensions: ${info.extensionsUsed.join(", ") || "none"}`);

  const assetValidation = await validateGlbAsset(
    {
      key: "proof.asphalt",
      meta: {
        triangles: info.triangles,
        drawCalls: info.drawCalls,
        boundsM: info.boundsM,
      },
    },
    outputPath,
    { car: false },
  );
  if (assetValidation.errors.length > 0) {
    throw new Error(
      `Asset validator rejected the proof GLB:\n${assetValidation.errors.join(
        "\n",
      )}`,
    );
  }
  log.ok(
    `asset validator: 0 errors, ${assetValidation.warnings.length} warnings`,
  );

  const ktx2Bytes = await extractKtx2(outputPath, ktx2Path);
  const header = parseKtx2Header(ktx2Bytes);
  log.ok(
    `KTX2 ${header.pixelWidth}x${header.pixelHeight}, ${header.levelCount} mips, ` +
      `vkFormat ${header.vkFormat}, supercompression ${header.supercompressionScheme}`,
  );
  if (!isBasisUniversal(header)) {
    throw new Error("KTX2 is not Basis Universal transcodable.");
  }
  if (
    header.pixelWidth !== TEXTURE_SIZE ||
    header.pixelHeight !== TEXTURE_SIZE
  ) {
    throw new Error("KTX2 dimensions do not match the source texture.");
  }
  if (header.levelCount < 2) {
    throw new Error("KTX2 has no mip levels.");
  }

  log.step("Validating with the Khronos glTF Validator");
  const report = await validateGlb(outputPath);
  const errors = report.issues.numErrors ?? 0;
  const warnings = report.issues.numWarnings ?? 0;
  if (errors > 0 || !hasExtension(report, "KHR_texture_basisu")) {
    throw new Error(
      `Validator failed: ${errors} errors, ${warnings} warnings, extensions ${(
        report.info?.extensionsUsed ?? []
      ).join(", ")}`,
    );
  }
  if (!info.extensionsUsed.includes("EXT_meshopt_compression")) {
    throw new Error("Meshopt compression extension was not written.");
  }
  log.ok(`Khronos glTF Validator: 0 errors, ${warnings} warnings`);

  log.step("Validating the KTX2 container with KTX-Software");
  const ktxValidation = await runKtxValidator(ktx2Path);
  if (!ktxValidation.available) {
    log.warn(
      "ktx validate not found; set KTX_CLI to the KTX-Software ktx executable for a full container check.",
    );
  } else if (ktxValidation.valid !== true) {
    throw new Error(
      `ktx validate failed: ${JSON.stringify(ktxValidation, null, 2)}`,
    );
  } else {
    log.ok("KTX-Software ktx validate --gltf-basisu: valid, 0 messages");
  }

  const reportObject = {
    schemaVersion: 1,
    proof: "ktx2-encoder-on-windows",
    texture: {
      width: header.pixelWidth,
      height: header.pixelHeight,
      mipLevels: header.levelCount,
      vkFormat: header.vkFormat,
      supercompressionScheme: header.supercompressionScheme,
      pngBytes: png.bytes,
      ktx2Bytes: ktx2Bytes.byteLength,
      ktx2Sha256: sha256Bytes(ktx2Bytes),
    },
    glb: {
      sourceBytes: (await stat(inputPath)).size,
      optimizedBytes: outputStat.size,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
      extensionsUsed: info.extensionsUsed,
      sha256: await sha256File(outputPath),
    },
    validator: {
      tool: "Khronos glTF Validator",
      errors,
      warnings,
      messages: report.issues.messages?.slice(0, 20) ?? [],
    },
    assetValidator: {
      errors: assetValidation.errors,
      warnings: assetValidation.warnings,
    },
    ktxValidator: {
      tool: "KTX-Software ktx validate",
      ...ktxValidation,
    },
    elapsedSeconds: Number(((performance.now() - started) / 1000).toFixed(2)),
  };
  const reportPath = path.join(proofDir, "report.json");
  await writeFile(reportPath, `${JSON.stringify(reportObject, null, 2)}\n`);
  log.ok(`proof report: ${reportPath}`);
  process.stdout.write(`\n${JSON.stringify(reportObject, null, 2)}\n`);
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(
      error instanceof Error ? error.stack ?? error.message : String(error),
    );
    process.exitCode = 1;
  }
}
