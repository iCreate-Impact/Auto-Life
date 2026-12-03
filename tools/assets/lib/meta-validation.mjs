const WHEEL_IDS = ["frontLeft", "frontRight", "rearLeft", "rearRight"];

/**
 * A's accepted meta fields from packages/shared/src/assetManifest.ts. B keeps
 * content-specific metadata inside this set; unknown fields are warned about
 * because A's validator drops them and they would not reach the runtime.
 */
const KNOWN_META_FIELDS = new Set([
  "lod",
  "group",
  "triangles",
  "drawCalls",
  "boundsM",
  "paintMaterial",
  "liveryMaterial",
  "wheelNodes",
  "loopStartSeconds",
  "loopEndSeconds",
  "rpmMin",
  "rpmMax",
  "channels",
  "sampleRateHz",
]);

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

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isBoundsM(value) {
  return (
    isPlainObject(value) &&
    Array.isArray(value.min) &&
    Array.isArray(value.max) &&
    value.min.length === 3 &&
    value.max.length === 3 &&
    value.min.every((entry) => isFiniteNumber(entry)) &&
    value.max.every((entry) => isFiniteNumber(entry)) &&
    value.min[0] < value.max[0] &&
    value.min[1] < value.max[1] &&
    value.min[2] < value.max[2]
  );
}

function requireString(meta, field, path, errors) {
  if (!isNonEmptyString(meta[field])) {
    errors.push(`${path}.${field} must be a non-empty string.`);
  }
}

function requireNonNegativeInteger(meta, field, path, errors) {
  if (!Number.isInteger(meta[field]) || meta[field] < 0) {
    errors.push(`${path}.${field} must be a non-negative integer.`);
  }
}

function validateCommonMeta(meta, path, errors, warnings) {
  for (const field of Object.keys(meta)) {
    if (!KNOWN_META_FIELDS.has(field)) {
      warnings.push(`${path}.${field} is not in A's accepted meta fields.`);
    }
  }

  if (meta.lod !== undefined) {
    if (!Number.isInteger(meta.lod) || meta.lod < 0 || meta.lod > 20) {
      errors.push(`${path}.lod must be an integer from 0 to 20.`);
    }
  }
  if (meta.group !== undefined && !isNonEmptyString(meta.group)) {
    errors.push(`${path}.group must be a non-empty string.`);
  }
  for (const field of ["triangles", "drawCalls"]) {
    if (meta[field] !== undefined) {
      requireNonNegativeInteger(meta, field, path, errors);
    }
  }
  if (meta.boundsM !== undefined && !isBoundsM(meta.boundsM)) {
    errors.push(
      `${path}.boundsM must be {min:[x,y,z],max:[x,y,z]} with min < max.`,
    );
  }
  for (const field of ["paintMaterial", "liveryMaterial"]) {
    if (meta[field] !== undefined && !isNonEmptyString(meta[field])) {
      errors.push(`${path}.${field} must be a non-empty string.`);
    }
  }

  if (meta.wheelNodes !== undefined) {
    if (!isPlainObject(meta.wheelNodes)) {
      errors.push(`${path}.wheelNodes must be an object.`);
    } else {
      const keys = Object.keys(meta.wheelNodes);
      if (
        keys.length !== WHEEL_IDS.length ||
        WHEEL_IDS.some((wheelId) => !keys.includes(wheelId)) ||
        keys.some((key) => !WHEEL_IDS.includes(key))
      ) {
        errors.push(
          `${path}.wheelNodes must contain exactly ${WHEEL_IDS.join(", ")}.`,
        );
      }
      for (const wheelId of WHEEL_IDS) {
        if (!isNonEmptyString(meta.wheelNodes[wheelId])) {
          errors.push(
            `${path}.wheelNodes.${wheelId} must name the GLB wheel node.`,
          );
        }
      }
    }
  }

  const hasLoopStart = meta.loopStartSeconds !== undefined;
  const hasLoopEnd = meta.loopEndSeconds !== undefined;
  if (hasLoopStart || hasLoopEnd) {
    const start = meta.loopStartSeconds;
    const end = meta.loopEndSeconds;
    if (
      !isFiniteNumber(start) ||
      !isFiniteNumber(end) ||
      start < 0 ||
      end <= start
    ) {
      errors.push(
        `${path} needs 0 <= loopStartSeconds < loopEndSeconds when either loop field is present.`,
      );
    }
  }

  const hasRpmMin = meta.rpmMin !== undefined;
  const hasRpmMax = meta.rpmMax !== undefined;
  if (hasRpmMin || hasRpmMax) {
    if (
      !isFiniteNumber(meta.rpmMin) ||
      !isFiniteNumber(meta.rpmMax) ||
      meta.rpmMin < 0 ||
      meta.rpmMax <= meta.rpmMin
    ) {
      errors.push(
        `${path} needs 0 <= rpmMin < rpmMax when either RPM field is present.`,
      );
    }
  }

  if (meta.channels !== undefined) {
    if (!Number.isInteger(meta.channels) || meta.channels < 1 || meta.channels > 8) {
      errors.push(`${path}.channels must be an integer from 1 to 8.`);
    }
  }
  if (meta.sampleRateHz !== undefined) {
    if (
      !Number.isInteger(meta.sampleRateHz) ||
      meta.sampleRateHz < 8000 ||
      meta.sampleRateHz > 192000
    ) {
      errors.push(
        `${path}.sampleRateHz must be an integer from 8000 to 192000.`,
      );
    }
  }
}

function isCarModelMeta(meta) {
  return (
    meta.wheelNodes !== undefined ||
    meta.paintMaterial !== undefined ||
    meta.liveryMaterial !== undefined ||
    (typeof meta.group === "string" && meta.group.startsWith("car."))
  );
}

function validateModelMeta(meta, path, errors) {
  if (!Number.isInteger(meta.lod) || meta.lod < 0 || meta.lod > 2) {
    errors.push(`${path}.lod must be 0, 1, or 2 for a runtime model.`);
  }
  requireString(meta, "group", path, errors);
  requireNonNegativeInteger(meta, "triangles", path, errors);
  requireNonNegativeInteger(meta, "drawCalls", path, errors);
  if (!isBoundsM(meta.boundsM)) {
    errors.push(`${path}.boundsM must be min/max extents in metres.`);
  }

  if (isCarModelMeta(meta)) {
    requireString(meta, "paintMaterial", path, errors);
    requireString(meta, "liveryMaterial", path, errors);
    if (!isPlainObject(meta.wheelNodes)) {
      errors.push(`${path}.wheelNodes is required for a car model.`);
    }
  }
}

function validateTextureMeta(meta, path, errors, warnings) {
  if (meta.group === undefined) {
    warnings.push(`${path}.group is missing; texture budget grouping is skipped.`);
  }
}

function validateAudioMeta(meta, path, errors) {
  if (!Number.isInteger(meta.channels)) {
    errors.push(`${path}.channels is required (1 to 8).`);
  }
  if (!Number.isInteger(meta.sampleRateHz)) {
    errors.push(`${path}.sampleRateHz is required (8000 to 192000).`);
  }
}

const VALIDATORS = {
  model: validateModelMeta,
  texture: validateTextureMeta,
  audio: validateAudioMeta,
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
  validateCommonMeta(asset.meta, `${path}.meta`, errors, warnings);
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
