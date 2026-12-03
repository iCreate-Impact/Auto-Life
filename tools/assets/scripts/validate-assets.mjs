import { readFile, stat } from "node:fs/promises";
import process from "node:process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { checkBudgets, loadBudgets } from "../lib/budgets.mjs";
import {
  isOggOpus,
  isOtf,
  isTtf,
  isWoff,
  isWoff2,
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
  model: ["model/gltf-binary"],
  texture: ["image/ktx2"],
  font: ["font/woff", "font/woff2", "font/ttf", "font/otf"],
};

async function validateTexture(asset, absolutePath, budgets) {
  const errors = [];
  const warnings = [];
  const header = parseKtx2Header(new Uint8Array(await readFile(absolutePath)));
  const group = asset.meta?.group ?? "";
  const maxPx = group.startsWith("car.")
    ? budgets.car.maxTexturePx
    : budgets.texture.maxWidth;
  if (header.pixelWidth > maxPx || header.pixelHeight > maxPx) {
    errors.push(
      `KTX2 ${header.pixelWidth}x${header.pixelHeight} exceeds ${maxPx}px.`,
    );
  }
  if (header.levelCount < 1) {
    errors.push("KTX2 has no levels.");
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

async function validateJson(asset, absolutePath, label) {
  const errors = [];
  const warnings = [];
  try {
    JSON.parse(await readFile(absolutePath, "utf8"));
  } catch (error) {
    errors.push(
      `${label} is not valid JSON: ${error instanceof Error ? error.message : error}`,
    );
  }
  if (label === "environment") {
    warnings.push(
      "environment schema is not yet defined by A; C1 validates JSON syntax only.",
    );
  }
  return { errors, warnings };
}

async function validateFont(asset, absolutePath) {
  const errors = [];
  const bytes = await readFirstBytes(absolutePath, 64);
  const ok =
    isWoff(bytes) || isWoff2(bytes) || isTtf(bytes) || isOtf(bytes);
  if (!ok) {
    errors.push("font file is not WOFF, WOFF2, TTF, or OTF.");
  }
  return { errors, warnings: [] };
}

function isCarModel(asset) {
  if (asset.kind !== "model") {
    return false;
  }
  const meta = asset.meta ?? {};
  return (
    meta.wheelNodes !== undefined ||
    meta.paintMaterial !== undefined ||
    meta.liveryMaterial !== undefined ||
    (typeof meta.group === "string" && meta.group.startsWith("car."))
  );
}

async function validateAsset(asset, { skipHash, budgets }) {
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

  if (asset.kind === "model") {
    const { validateGlbAsset } = await import("../lib/glb-asset-validation.mjs");
    const glbResult = await validateGlbAsset(asset, absolutePath, {
      car: isCarModel(asset),
    });
    errors.push(...glbResult.errors);
    warnings.push(...glbResult.warnings);
  } else if (asset.kind === "texture") {
    try {
      const textureResult = await validateTexture(asset, absolutePath, budgets);
      errors.push(...textureResult.errors);
      warnings.push(...textureResult.warnings);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  } else if (asset.kind === "audio") {
    const audioResult = await validateAudio(asset, absolutePath);
    errors.push(...audioResult.errors);
    warnings.push(...audioResult.warnings);
  } else if (asset.kind === "font") {
    const fontResult = await validateFont(asset, absolutePath);
    errors.push(...fontResult.errors);
    warnings.push(...fontResult.warnings);
  } else if (asset.kind === "environment") {
    const jsonResult = await validateJson(asset, absolutePath, "environment");
    errors.push(...jsonResult.errors);
    warnings.push(...jsonResult.warnings);
  } else if (asset.kind === "data") {
    if (asset.url.endsWith(".json") || asset.mimeType.includes("json")) {
      const jsonResult = await validateJson(asset, absolutePath, "data");
      errors.push(...jsonResult.errors);
      warnings.push(...jsonResult.warnings);
    } else {
      warnings.push("data file is not JSON; only its bytes/hash are checked.");
    }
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
      budgets,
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
      `build ${manifest.buildId ?? "?"}`,
  );
  for (const [kind, bytes] of [...totals].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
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
