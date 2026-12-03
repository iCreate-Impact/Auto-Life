import { inspectGlb, validateGlb } from "./gltf.mjs";

const WHEEL_IDS = ["frontLeft", "frontRight", "rearLeft", "rearRight"];

function normalizeBounds(bounds) {
  if (!bounds) {
    return null;
  }
  if (Array.isArray(bounds)) {
    return bounds;
  }
  return [...bounds.min, ...bounds.max];
}

function boundsMatch(actual, expected, tolerance = 0.01) {
  const a = normalizeBounds(actual);
  const e = normalizeBounds(expected);
  if (!a || !e || a.length !== 6 || e.length !== 6) {
    return false;
  }
  return a.every((value, index) => Math.abs(value - e[index]) <= tolerance);
}

function validatorMessages(report, limit = 5) {
  return (report.issues?.messages ?? [])
    .filter((message) => message.severity === 0)
    .slice(0, limit)
    .map((message) => `${message.code}: ${message.message}`);
}

function checkWheels(asset, info, errors, warnings) {
  const expected = asset.meta?.wheelNodes;
  if (!expected || typeof expected !== "object") {
    return;
  }
  const nodeNames = new Map();
  for (const node of info.nodes) {
    if (!node.name) {
      continue;
    }
    nodeNames.set(node.name, (nodeNames.get(node.name) ?? 0) + 1);
  }
  for (const wheelId of WHEEL_IDS) {
    const nodeName = expected[wheelId];
    if (typeof nodeName !== "string" || nodeName.length === 0) {
      errors.push(`${asset.key}: wheelNodes.${wheelId} is missing.`);
      continue;
    }
    if (nodeName !== wheelId) {
      errors.push(
        `${asset.key}: wheelNodes.${wheelId} is "${nodeName}"; use the exact wheel id.`,
      );
    }
    const count = nodeNames.get(nodeName) ?? 0;
    if (count === 0) {
      errors.push(`${asset.key}: GLB has no node named "${nodeName}".`);
    } else if (count > 1) {
      errors.push(`${asset.key}: GLB has ${count} nodes named "${nodeName}".`);
    }
  }
  const wheelNodeCount = WHEEL_IDS.filter((id) =>
    nodeNames.has(expected[id]),
  ).length;
  if (wheelNodeCount !== 4) {
    warnings.push(`${asset.key}: only ${wheelNodeCount}/4 wheel nodes resolved.`);
  }
}

function checkMaterials(asset, info, errors) {
  const names = new Set(info.materials);
  for (const field of ["paintMaterial", "liveryMaterial"]) {
    const material = asset.meta?.[field];
    if (typeof material === "string" && !names.has(material)) {
      errors.push(`${asset.key}: missing material "${material}" (${field}).`);
    }
  }
}

/**
 * Validate a car or track GLB against its manifest metadata and the Khronos
 * glTF Validator. Cars must have meshopt geometry, KTX2 textures, and the four
 * exact wheel node names.
 */
export async function validateGlbAsset(asset, glbPath, { car = false } = {}) {
  const errors = [];
  const warnings = [];
  const info = await inspectGlb(glbPath);
  const report = await validateGlb(glbPath);
  const numErrors = report.issues?.numErrors ?? 0;
  const numWarnings = report.issues?.numWarnings ?? 0;
  if (numErrors > 0) {
    errors.push(
      `${asset.key}: Khronos glTF Validator reported ${numErrors} errors: ${validatorMessages(
        report,
      ).join("; ")}`,
    );
  }
  if (numWarnings > 0) {
    warnings.push(
      `${asset.key}: Khronos glTF Validator reported ${numWarnings} warnings.`,
    );
  }

  if (!info.extensionsUsed.includes("EXT_meshopt_compression")) {
    errors.push(`${asset.key}: GLB is missing EXT_meshopt_compression.`);
  }
  if (info.textures.length > 0) {
    if (!info.extensionsUsed.includes("KHR_texture_basisu")) {
      errors.push(`${asset.key}: GLB is missing KHR_texture_basisu.`);
    }
    const nonKtx2 = info.textures.filter(
      (texture) => texture.mimeType !== "image/ktx2",
    );
    if (nonKtx2.length > 0) {
      errors.push(
        `${asset.key}: ${nonKtx2.length} texture(s) are not KTX2: ${nonKtx2
          .map((texture) => texture.name || texture.uri || "<unnamed>")
          .join(", ")}`,
      );
    }
  } else if (car) {
    errors.push(`${asset.key}: car model has no textures (paint/livery needed).`);
  }

  if (asset.meta?.triangles !== info.triangles) {
    errors.push(
      `${asset.key}: meta.triangles ${asset.meta?.triangles} != GLB ${info.triangles}.`,
    );
  }
  if (asset.meta?.drawCalls !== info.drawCalls) {
    errors.push(
      `${asset.key}: meta.drawCalls ${asset.meta?.drawCalls} != GLB ${info.drawCalls}.`,
    );
  }
  if (!boundsMatch(info.boundsM, asset.meta?.boundsM)) {
    errors.push(
      `${asset.key}: meta.boundsM does not match GLB bounds ${JSON.stringify(
        info.boundsM,
      )}.`,
    );
  }

  if (car) {
    checkWheels(asset, info, errors, warnings);
    checkMaterials(asset, info, errors);
  }

  return { errors, warnings, info };
}

export { WHEEL_IDS };
