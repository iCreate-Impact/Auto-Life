import { readFile, stat } from "node:fs/promises";
import process from "node:process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { checkBudgets, loadBudgets } from "../lib/budgets.mjs";
import {
  isKtx2,
  isOggOpus,
  isPng,
  isSvg,
  isWebp,
  readFirstBytes,
} from "../lib/file-signatures.mjs";
import { sha256File } from "../lib/hash.mjs";
import { formatBytes, log } from "../lib/log.mjs";
import { parseKtx2Header } from "../lib/ktx2.mjs";
import {
  listUnregisteredFiles,
  loadRegistry,
  readManifest,
} from "../lib/manifest.mjs";
import { validateManifest } from "../lib/manifest-validation.mjs";
import {
  budgetsPath,
  manifestPath,
  registryPath,
  resolveAssetPath,
} from "../lib/paths.mjs";

const MIME_BY_KIND = {
  "car-model": ["model/gltf-binary"],
  "track-model": ["model/gltf-binary"],
  texture: ["image/ktx2"],
};

async function validateTexture(asset, absolutePath) {
  const errors = [];
  const warnings = [];
  const header = parseKtx2Header(new Uint8Array(await readFile(absolutePath)));
  if (header.pixelWidth !== asset.meta.width) {
    errors.push(`KTX2 width ${header.pixelWidth} != meta.width ${asset.meta.width}.`);
  }
  if (header.pixelHeight !== asset.meta.height) {
    errors.push(
      `KTX2 height ${header.pixelHeight} != meta.height ${asset.meta.height}.`,
    );
  }
  if (header.levelCount < 1) {
    errors.push("KTX2 has no levels.");
  }
  if (
    asset.meta.mipLevels !== undefined &&
    header.levelCount !== asset.meta.mipLevels
  ) {
    warnings.push(
      `KTX2 levelCount ${header.levelCount} != meta.mipLevels ${asset.meta.mipLevels}.`,
    );
  }
  if (
    (asset.meta.channel === "normal" || asset.meta.channel === "orm") &&
    asset.meta.colorSpace !== "linear"
  ) {
    warnings.push(`${asset.meta.channel} texture should use linear color space.`);
  }
  if (
    (asset.meta.channel === "albedo" || asset.meta.channel === "emissive") &&
    asset.meta.colorSpace !== "srgb"
  ) {
    warnings.push(`${asset.meta.channel} texture should use sRGB color space.`);
  }
  return { errors, warnings };
}

async function validateAudio(asset, absolutePath) {
  const errors = [];
  const warnings = [];
  const bytes = await readFirstBytes(absolutePath, 1024);
  if (!isOggOpus(bytes)) {
    errors.push("audio is not an Ogg Opus stream (missing OggS/OpusHead).");
  }
  if (!asset.mimeType.startsWith("audio/ogg")) {
    errors.push(`expected audio/ogg, got ${asset.mimeType}.`);
  }
  warnings.push(
    "duration/codec probe is deferred to C6; this check verifies the container signature only.",
  );
  return { errors, warnings };
}

async function validateEnvironment(asset, absolutePath) {
  const errors = [];
  const warnings = [];
  const document = JSON.parse(await readFile(absolutePath, "utf8"));
  const ids = Array.isArray(document.presets)
    ? document.presets.map((preset) => preset.id)
    : document.presetIds;
  if (!Array.isArray(ids)) {
    errors.push("environment JSON must contain presets[].id or presetIds.");
  } else {
    for (const id of asset.meta.presetIds ?? []) {
      if (!ids.includes(id)) {
        errors.push(`environment JSON is missing preset "${id}".`);
      }
    }
  }
  warnings.push(
    "environment schema is provisional until Workstream A publishes its sky/time-of-day contract.",
  );
  return { errors, warnings };
}

async function validateUi(asset, absolutePath) {
  const errors = [];
  const bytes = await readFirstBytes(absolutePath, 1024);
  const format = asset.meta.format;
  const ok =
    (format === "svg" && isSvg(bytes)) ||
    (format === "png" && isPng(bytes)) ||
    (format === "webp" && isWebp(bytes)) ||
    (format === "ktx2" && isKtx2(bytes));
  if (!ok) {
    errors.push(`UI file is not a valid ${format}.`);
  }
  return { errors, warnings: [] };
}

async function validateAsset(asset, { skipHash }) {
  const errors = [];
  const warnings = [];
  const expectedMimeTypes = MIME_BY_KIND[asset.kind];
  if (expectedMimeTypes && !expectedMimeTypes.includes(asset.mimeType)) {
    errors.push(
      `expected ${expectedMimeTypes.join(" or ")}, got ${asset.mimeType}.`,
    );
  }
  const absolutePath = resolveAssetPath(asset.url);
  let fileStat;
  try {
    fileStat = await stat(absolutePath);
  } catch {
    errors.push(`missing file: ${asset.url}`);
    return { errors, warnings };
  }
  if (!fileStat.isFile()) {
    errors.push(`not a file: ${asset.url}`);
    return { errors, warnings };
  }
  if (fileStat.size !== asset.bytes) {
    errors.push(
      `size ${formatBytes(fileStat.size)} != manifest ${formatBytes(asset.bytes)}.`,
    );
  }
  if (!skipHash) {
    const actual = await sha256File(absolutePath);
    if (actual !== asset.sha256) {
      errors.push(`sha256 mismatch (actual ${actual}).`);
    }
  }

  if (asset.kind === "car-model" || asset.kind === "track-model") {
    const { validateGlbAsset } = await import("../lib/glb-asset-validation.mjs");
    const glbResult = await validateGlbAsset(asset, absolutePath, {
      car: asset.kind === "car-model",
    });
    errors.push(...glbResult.errors);
    warnings.push(...glbResult.warnings);
  } else if (asset.kind === "texture") {
    try {
      const textureResult = await validateTexture(asset, absolutePath);
      errors.push(...textureResult.errors);
      warnings.push(...textureResult.warnings);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  } else if (asset.kind === "audio") {
    const audioResult = await validateAudio(asset, absolutePath);
    errors.push(...audioResult.errors);
    warnings.push(...audioResult.warnings);
  } else if (asset.kind === "environment") {
    try {
      const environmentResult = await validateEnvironment(asset, absolutePath);
      errors.push(...environmentResult.errors);
      warnings.push(...environmentResult.warnings);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  } else if (asset.kind === "ui") {
    const uiResult = await validateUi(asset, absolutePath);
    errors.push(...uiResult.errors);
  }

  return { errors, warnings };
}

async function main() {
  const { values } = parseArgs({
    options: {
      "require-assets": { type: "boolean", default: false },
      "skip-hash": { type: "boolean", default: false },
    },
  });
  log.step("Validating asset manifest");
  const manifest = await readManifest(manifestPath);
  const manifestStat = await stat(manifestPath);
  const validation = validateManifest(manifest, {
    allowEmpty: !values["require-assets"],
  });
  const budgets = await loadBudgets(budgetsPath);
  const budgetResult = checkBudgets(manifest, budgets, {
    manifestBytes: manifestStat.size,
  });

  const errors = [
    ...validation.errors.map((error) => `manifest: ${error}`),
    ...budgetResult.errors.map((error) => `budget: ${error}`),
  ];
  const warnings = [
    ...validation.warnings.map((warning) => `manifest: ${warning}`),
    ...budgetResult.warnings.map((warning) => `budget: ${warning}`),
  ];

  const registry = await loadRegistry(registryPath);
  const unregistered = await listUnregisteredFiles(registry);
  for (const entry of unregistered) {
    errors.push(`unregistered file: ${entry}`);
  }

  const totals = new Map();
  for (const asset of manifest.assets ?? []) {
    totals.set(asset.kind, (totals.get(asset.kind) ?? 0) + asset.bytes);
    const result = await validateAsset(asset, {
      skipHash: values["skip-hash"],
    });
    errors.push(...result.errors.map((error) => `${asset.key}: ${error}`));
    warnings.push(...result.warnings.map((warning) => `${asset.key}: ${warning}`));
  }
  for (const warning of warnings) {
    log.warn(warning);
  }
  for (const error of errors) {
    log.error(error);
  }

  const totalBytes = (manifest.assets ?? []).reduce(
    (sum, asset) => sum + asset.bytes,
    0,
  );
  log.info(
    `${manifest.assets?.length ?? 0} assets, ${formatBytes(totalBytes)}, ` +
      `build ${manifest.buildId?.slice(0, 19) ?? "?"}...`,
  );
  for (const [kind, bytes] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
    log.info(`${kind}: ${formatBytes(bytes)}`);
  }
  if (errors.length > 0) {
    throw new Error(`${errors.length} validation error(s).`);
  }
  log.ok("manifest and all assets passed validation");
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
