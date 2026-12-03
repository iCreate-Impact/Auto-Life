import { readFile } from "node:fs/promises";

import { formatBytes } from "./log.mjs";

export async function loadBudgets(budgetsPath) {
  const budgets = JSON.parse(await readFile(budgetsPath, "utf8"));
  if (budgets.schemaVersion !== 1) {
    throw new Error("Budgets schemaVersion must be 1.");
  }
  return budgets;
}

function overBudget(errors, label, actual, limit) {
  if (Number.isFinite(actual) && Number.isFinite(limit) && actual > limit) {
    errors.push(`${label} is ${formatBytes(actual)} (limit ${formatBytes(limit)}).`);
  }
}

function overCount(errors, label, actual, limit) {
  if (Number.isInteger(actual) && Number.isInteger(limit) && actual > limit) {
    errors.push(`${label} is ${actual} (limit ${limit}).`);
  }
}

function checkCarAsset(asset, budgets, errors, warnings) {
  const car = budgets.car;
  const meta = asset.meta ?? {};
  const lod = meta.lod;
  if (lod === 0) {
    overBudget(
      errors,
      `${asset.key} carriage`,
      asset.bytes,
      car.maxLod0Bytes,
    );
    overCount(
      errors,
      `${asset.key} triangles`,
      meta.triangles,
      car.maxLod0Triangles,
    );
    const perModel = meta.carId ? car.perModel?.[meta.carId] : undefined;
    if (perModel?.maxLod0Triangles) {
      overCount(
        errors,
        `${asset.key} triangles for ${meta.carId}`,
        meta.triangles,
        perModel.maxLod0Triangles,
      );
    }
    overCount(
      errors,
      `${asset.key} draw calls`,
      meta.drawCalls,
      car.maxLod0DrawCalls,
    );
  } else if (lod === 1) {
    overBudget(
      errors,
      `${asset.key} carriage`,
      asset.bytes,
      car.maxLod1Bytes,
    );
    overCount(
      errors,
      `${asset.key} triangles`,
      meta.triangles,
      car.maxLod1Triangles,
    );
  } else if (lod === 2) {
    overBudget(
      errors,
      `${asset.key} carriage`,
      asset.bytes,
      car.maxLod2Bytes,
    );
    overCount(
      errors,
      `${asset.key} triangles`,
      meta.triangles,
      car.maxLod2Triangles,
    );
  } else {
    warnings.push(`${asset.key} has no recognised LOD for budget checks.`);
  }
}

function checkTextureAsset(asset, budgets, errors) {
  const meta = asset.meta ?? {};
  const isCarTexture =
    typeof meta.group === "string" && meta.group.startsWith("car.");
  const maxWidth = isCarTexture
    ? budgets.car.maxTexturePx
    : budgets.texture.maxWidth;
  const maxHeight = isCarTexture
    ? budgets.car.maxTexturePx
    : budgets.texture.maxHeight;
  overCount(errors, `${asset.key} width`, meta.width, maxWidth);
  overCount(errors, `${asset.key} height`, meta.height, maxHeight);
  overBudget(errors, asset.key, asset.bytes, budgets.texture.maxBytes);
}

function checkTrackModelAsset(asset, budgets, errors) {
  const meta = asset.meta ?? {};
  overBudget(
    errors,
    asset.key,
    asset.bytes,
    budgets.trackModel.maxBytes,
  );
  overCount(
    errors,
    `${asset.key} draw calls`,
    meta.drawCalls,
    budgets.trackModel.maxDrawCalls,
  );
  const limit =
    meta.category === "prop"
      ? budgets.trackModel.propMaxTriangles
      : budgets.trackModel.structureMaxTriangles;
  overCount(errors, `${asset.key} triangles`, meta.triangles, limit);
}

function checkAudioAsset(asset, budgets, errors) {
  const meta = asset.meta ?? {};
  const category = meta.category;
  if (category === "engine-loop") {
    overBudget(
      errors,
      asset.key,
      asset.bytes,
      budgets.audio.maxEngineLoopBytes,
    );
  } else if (category === "ui") {
    overBudget(errors, asset.key, asset.bytes, budgets.audio.maxUiBytes);
  } else {
    overBudget(errors, asset.key, asset.bytes, budgets.audio.maxSfxBytes);
  }
  if (
    Number.isInteger(meta.sampleRateHz) &&
    meta.sampleRateHz < budgets.audio.minSampleRateHz
  ) {
    errors.push(
      `${asset.key} sample rate is ${meta.sampleRateHz} Hz (minimum ${budgets.audio.minSampleRateHz}).`,
    );
  }
}

/**
 * Check per-asset and grouped budgets. Missing metadata is left to the
 * manifest validator; this function only enforces numbers that are present.
 */
export function checkBudgets(manifest, budgets, { manifestBytes } = {}) {
  const errors = [];
  const warnings = [];
  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
  const totals = {
    car: new Map(),
    track: new Map(),
    audio: 0,
    ui: 0,
  };

  for (const asset of assets) {
    const meta = asset.meta ?? {};
    if (asset.kind === "car-model") {
      checkCarAsset(asset, budgets, errors, warnings);
    } else if (asset.kind === "texture") {
      checkTextureAsset(asset, budgets, errors);
    } else if (asset.kind === "track-model") {
      checkTrackModelAsset(asset, budgets, errors);
    } else if (asset.kind === "audio") {
      checkAudioAsset(asset, budgets, errors);
      totals.audio += asset.bytes;
    } else if (asset.kind === "ui") {
      totals.ui += asset.bytes;
    }

    if (
      (asset.kind === "car-model" || asset.kind === "texture") &&
      typeof meta.group === "string"
    ) {
      if (meta.group.startsWith("car.")) {
        totals.car.set(
          meta.group,
          (totals.car.get(meta.group) ?? 0) + asset.bytes,
        );
      } else if (meta.group.startsWith("track.")) {
        totals.track.set(
          meta.group,
          (totals.track.get(meta.group) ?? 0) + asset.bytes,
        );
      }
    }
    if (
      asset.kind === "track-model" &&
      typeof meta.group === "string" &&
      meta.group.startsWith("track.")
    ) {
      totals.track.set(
        meta.group,
        (totals.track.get(meta.group) ?? 0) + asset.bytes,
      );
    }
  }

  for (const [group, bytes] of totals.car) {
    overBudget(errors, `${group} total`, bytes, budgets.car.maxTotalBytes);
  }
  for (const [group, bytes] of totals.track) {
    overBudget(errors, `${group} total`, bytes, budgets.track.maxTotalBytes);
  }
  overBudget(errors, "audio total", totals.audio, budgets.audio.maxTotalBytes);
  overBudget(errors, "ui total", totals.ui, budgets.ui.maxTotalBytes);
  if (Number.isFinite(manifestBytes)) {
    overBudget(
      errors,
      "manifest",
      manifestBytes,
      budgets.manifest.maxBytes,
    );
  }

  return { errors, warnings };
}
