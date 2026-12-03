const WHEEL_IDS = ["frontLeft", "frontRight", "rearLeft", "rearRight"];

function isPlainObject(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isBoundsM(value) {
  if (Array.isArray(value)) {
    return (
      value.length === 6 &&
      value.every((entry) => isFiniteNumber(entry)) &&
      value[0] <= value[3] &&
      value[1] <= value[4] &&
      value[2] <= value[5]
    );
  }
  return (
    isPlainObject(value) &&
    Array.isArray(value.min) &&
    Array.isArray(value.max) &&
    value.min.length === 3 &&
    value.max.length === 3 &&
    value.min.every((entry) => isFiniteNumber(entry)) &&
    value.max.every((entry) => isFiniteNumber(entry)) &&
    value.min[0] <= value.max[0] &&
    value.min[1] <= value.max[1] &&
    value.min[2] <= value.max[2]
  );
}

function requireString(meta, field, path, errors) {
  if (!isNonEmptyString(meta[field])) {
    errors.push(`${path}.${field} must be a non-empty string.`);
  }
}

function requirePositiveInteger(meta, field, path, errors) {
  if (!isPositiveInteger(meta[field])) {
    errors.push(`${path}.${field} must be a positive integer.`);
  }
}

function validateCarMeta(meta, path, errors, warnings) {
  requireString(meta, "carId", path, errors);
  requireString(meta, "group", path, errors);
  requireString(meta, "paintMaterial", path, errors);
  requireString(meta, "liveryMaterial", path, errors);
  if (
    isNonEmptyString(meta.group) &&
    !/^car\.[a-z0-9-]+$/.test(meta.group)
  ) {
    errors.push(`${path}.group must look like car.<car-id>.`);
  }
  if (!Number.isInteger(meta.lod) || meta.lod < 0 || meta.lod > 2) {
    errors.push(`${path}.lod must be 0, 1, or 2.`);
  }
  requirePositiveInteger(meta, "triangles", path, errors);
  requirePositiveInteger(meta, "drawCalls", path, errors);
  if (!isBoundsM(meta.boundsM)) {
    errors.push(`${path}.boundsM must be min/max extents in metres.`);
  }

  if (!isPlainObject(meta.wheelNodes)) {
    errors.push(`${path}.wheelNodes must be an object.`);
    return;
  }
  for (const wheelId of WHEEL_IDS) {
    if (!isNonEmptyString(meta.wheelNodes[wheelId])) {
      errors.push(
        `${path}.wheelNodes.${wheelId} must name the GLB wheel node.`,
      );
    }
  }
  for (const key of Object.keys(meta.wheelNodes)) {
    if (!WHEEL_IDS.includes(key)) {
      warnings.push(`${path}.wheelNodes has an unknown wheel id: ${key}`);
    }
  }
}

function validateTrackMeta(meta, path, errors, warnings) {
  requireString(meta, "category", path, errors);
  requireString(meta, "group", path, errors);
  if (typeof meta.shared !== "boolean") {
    errors.push(`${path}.shared must be a boolean.`);
  }
  if (!Number.isInteger(meta.lod) || meta.lod < 0 || meta.lod > 2) {
    errors.push(`${path}.lod must be 0, 1, or 2.`);
  }
  requirePositiveInteger(meta, "triangles", path, errors);
  requirePositiveInteger(meta, "drawCalls", path, errors);
  if (!isBoundsM(meta.boundsM)) {
    errors.push(`${path}.boundsM must be min/max extents in metres.`);
  }
  if (meta.shared === false) {
    requireString(meta, "trackId", path, errors);
  } else if (meta.trackId !== undefined) {
    requireString(meta, "trackId", path, errors);
  }
  if (
    isNonEmptyString(meta.category) &&
    !["prop", "structure", "barrier", "surface"].includes(meta.category)
  ) {
    warnings.push(
      `${path}.category is not one of prop, structure, barrier, surface.`,
    );
  }
}

function validateTextureMeta(meta, path, errors, warnings) {
  requireString(meta, "material", path, errors);
  if (!["albedo", "normal", "orm", "emissive", "mask"].includes(meta.channel)) {
    errors.push(
      `${path}.channel must be albedo, normal, orm, emissive, or mask.`,
    );
  }
  if (!["srgb", "linear"].includes(meta.colorSpace)) {
    errors.push(`${path}.colorSpace must be srgb or linear.`);
  }
  requirePositiveInteger(meta, "width", path, errors);
  requirePositiveInteger(meta, "height", path, errors);
  if (
    meta.mipLevels !== undefined &&
    (!Number.isInteger(meta.mipLevels) || meta.mipLevels < 1)
  ) {
    errors.push(`${path}.mipLevels must be a positive integer.`);
  }
  if (meta.metersPerUv !== undefined && !(isFiniteNumber(meta.metersPerUv) && meta.metersPerUv > 0)) {
    errors.push(`${path}.metersPerUv must be a positive number.`);
  }
  if (
    isPositiveInteger(meta.width) &&
    isPositiveInteger(meta.height) &&
    (meta.width > 2048 || meta.height > 2048)
  ) {
    warnings.push(`${path} is larger than 2048 px.`);
  }
}

function validateAudioMeta(meta, path, errors, warnings) {
  requireString(meta, "category", path, errors);
  if (typeof meta.loop !== "boolean") {
    errors.push(`${path}.loop must be a boolean.`);
  }
  if (![1, 2].includes(meta.channels)) {
    errors.push(`${path}.channels must be 1 or 2.`);
  }
  if (!Number.isInteger(meta.sampleRateHz) || meta.sampleRateHz < 8000) {
    errors.push(`${path}.sampleRateHz must be an integer >= 8000.`);
  }
  if (!(isFiniteNumber(meta.durationSeconds) && meta.durationSeconds > 0)) {
    errors.push(`${path}.durationSeconds must be positive.`);
  }
  if (meta.loop === true) {
    if (
      !isFiniteNumber(meta.loopStartSeconds) ||
      !isFiniteNumber(meta.loopEndSeconds) ||
      meta.loopStartSeconds < 0 ||
      meta.loopEndSeconds <= meta.loopStartSeconds
    ) {
      errors.push(
        `${path} loop assets need 0 <= loopStartSeconds < loopEndSeconds.`,
      );
    } else if (
      isFiniteNumber(meta.durationSeconds) &&
      meta.loopEndSeconds > meta.durationSeconds
    ) {
      errors.push(`${path}.loopEndSeconds exceeds durationSeconds.`);
    }
  } else if (
    meta.loopStartSeconds !== undefined ||
    meta.loopEndSeconds !== undefined
  ) {
    warnings.push(`${path} is not looping but has loop points.`);
  }
}

function validateEnvironmentMeta(meta, path, errors, warnings) {
  if (
    !Array.isArray(meta.presetIds) ||
    meta.presetIds.length === 0 ||
    !meta.presetIds.every((entry) => isNonEmptyString(entry))
  ) {
    errors.push(`${path}.presetIds must be a non-empty string array.`);
  }
  if (!Number.isInteger(meta.schemaVersion) || meta.schemaVersion < 1) {
    errors.push(`${path}.schemaVersion must be an integer >= 1.`);
  }
  if (meta.presetIds !== undefined) {
    warnings.push(
      `${path} environment presets are data-only until Workstream A's schema lands.`,
    );
  }
}

function validateUiMeta(meta, path, errors) {
  if (!["svg", "png", "webp", "ktx2"].includes(meta.format)) {
    errors.push(`${path}.format must be svg, png, webp, or ktx2.`);
  }
  for (const field of ["width", "height"]) {
    if (meta[field] !== undefined && !isPositiveInteger(meta[field])) {
      errors.push(`${path}.${field} must be a positive integer.`);
    }
  }
}

const VALIDATORS = {
  "car-model": validateCarMeta,
  "track-model": validateTrackMeta,
  texture: validateTextureMeta,
  audio: validateAudioMeta,
  environment: validateEnvironmentMeta,
  ui: validateUiMeta,
};

/**
 * @param {{ kind: string, meta: Record<string, unknown> }} asset
 * @param {string} path
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function validateAssetMeta(asset, path) {
  const errors = [];
  const warnings = [];
  if (
    typeof asset.meta !== "object" ||
    asset.meta === null ||
    Array.isArray(asset.meta)
  ) {
    errors.push(`${path}.meta must be an object.`);
    return { errors, warnings };
  }
  const validator = VALIDATORS[asset.kind];
  if (validator) {
    validator(asset.meta, `${path}.meta`, errors, warnings);
  }
  return { errors, warnings };
}

export function validateBoundsM(value) {
  return isBoundsM(value);
}

export function isNonEmptyStringValue(value) {
  return isNonEmptyString(value);
}
