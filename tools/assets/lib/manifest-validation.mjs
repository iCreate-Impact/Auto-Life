import {
  computeBuildId,
  DEFAULT_BASE_URL,
  MANIFEST_KINDS,
  MANIFEST_SCHEMA_VERSION,
} from "./manifest-constants.mjs";
import { isSafeAssetUrl, isSafeBaseUrl } from "./paths.mjs";
import {
  isNonEmptyStringValue,
  validateAssetMeta,
  validateBoundsM,
} from "./meta-validation.mjs";

const ASSET_FIELDS = new Set([
  "key",
  "kind",
  "url",
  "mimeType",
  "bytes",
  "sha256",
  "meta",
]);
const ZONE_FIELDS = new Set([
  "id",
  "kind",
  "trackId",
  "boundsM",
  "assetKeys",
  "dependencies",
]);
const MANIFEST_FIELDS = new Set([
  "schemaVersion",
  "id",
  "buildId",
  "baseUrl",
  "assets",
  "zones",
]);

function isPlainObject(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isMimeType(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !/[\u0000-\u001f]/.test(value) &&
    /^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]*(?:\s*;\s*[^;]+)?$/.test(
      value,
    )
  );
}

function validateAsset(asset, index, seenKeys, seenUrls, errors, warnings) {
  const path = `assets[${index}]`;
  if (!isPlainObject(asset)) {
    errors.push(`${path} must be an object.`);
    return null;
  }
  for (const field of Object.keys(asset)) {
    if (!ASSET_FIELDS.has(field)) {
      warnings.push(`${path} has an unknown field: ${field}`);
    }
  }

  if (!isNonEmptyStringValue(asset.key) || !/^[a-z0-9][a-z0-9._-]*$/.test(asset.key)) {
    errors.push(
      `${path}.key must use lowercase letters, digits, dots, underscores, or hyphens.`,
    );
  } else if (seenKeys.has(asset.key)) {
    errors.push(`${path}.key is duplicated: ${asset.key}`);
  } else {
    seenKeys.add(asset.key);
  }

  if (!MANIFEST_KINDS.includes(asset.kind)) {
    errors.push(
      `${path}.kind must be one of ${MANIFEST_KINDS.join(", ")}.`,
    );
  }

  if (!isSafeAssetUrl(asset.url)) {
    errors.push(
      `${path}.url must be a relative, forward-slash path without traversal.`,
    );
  } else if (seenUrls.has(asset.url)) {
    errors.push(`${path}.url is duplicated: ${asset.url}`);
  } else {
    seenUrls.add(asset.url);
  }

  if (!isMimeType(asset.mimeType)) {
    errors.push(`${path}.mimeType must be a valid media type.`);
  }
  if (!Number.isInteger(asset.bytes) || asset.bytes <= 0) {
    errors.push(`${path}.bytes must be a positive integer.`);
  }
  if (
    typeof asset.sha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(asset.sha256)
  ) {
    errors.push(`${path}.sha256 must be 64 lowercase hex characters.`);
  }
  if (!isPlainObject(asset.meta)) {
    errors.push(`${path}.meta must be an object.`);
  } else if (MANIFEST_KINDS.includes(asset.kind)) {
    const metaResult = validateAssetMeta(asset, path);
    errors.push(...metaResult.errors);
    warnings.push(...metaResult.warnings);
  }

  return asset.key;
}

function validateZones(zones, assetKeys, errors, warnings) {
  const zoneIds = new Set();
  for (let index = 0; index < zones.length; index += 1) {
    const zone = zones[index];
    const path = `zones[${index}]`;
    if (!isPlainObject(zone)) {
      errors.push(`${path} must be an object.`);
      continue;
    }
    for (const field of Object.keys(zone)) {
      if (!ZONE_FIELDS.has(field)) {
        warnings.push(`${path} has an unknown field: ${field}`);
      }
    }
    if (!isNonEmptyStringValue(zone.id)) {
      errors.push(`${path}.id must be a non-empty string.`);
    } else if (zoneIds.has(zone.id)) {
      errors.push(`${path}.id is duplicated: ${zone.id}`);
    } else {
      zoneIds.add(zone.id);
    }
    if (!isNonEmptyStringValue(zone.kind)) {
      errors.push(`${path}.kind must be a non-empty string.`);
    }
    if (zone.trackId !== null && !isNonEmptyStringValue(zone.trackId)) {
      errors.push(`${path}.trackId must be a string or null.`);
    }
    if (!validateBoundsM(zone.boundsM)) {
      errors.push(
        `${path}.boundsM must be a [minX,minY,minZ,maxX,maxY,maxZ] array or a min/max object.`,
      );
    }
    if (!Array.isArray(zone.assetKeys)) {
      errors.push(`${path}.assetKeys must be an array.`);
    } else {
      if (zone.assetKeys.length === 0) {
        warnings.push(`${path}.assetKeys is empty.`);
      }
      const seen = new Set();
      for (const key of zone.assetKeys) {
        if (!isNonEmptyStringValue(key)) {
          errors.push(`${path}.assetKeys must contain strings.`);
        } else if (seen.has(key)) {
          warnings.push(`${path}.assetKeys contains a duplicate: ${key}`);
        } else {
          seen.add(key);
          if (!assetKeys.has(key)) {
            errors.push(`${path}.assetKeys references missing asset: ${key}`);
          }
        }
      }
    }
    if (!Array.isArray(zone.dependencies)) {
      errors.push(`${path}.dependencies must be an array.`);
    } else if (
      !zone.dependencies.every((entry) => isNonEmptyStringValue(entry))
    ) {
      errors.push(`${path}.dependencies must contain strings.`);
    }
  }

  for (let index = 0; index < zones.length; index += 1) {
    const zone = zones[index];
    if (!isPlainObject(zone) || !Array.isArray(zone.dependencies)) {
      continue;
    }
    for (const dependency of zone.dependencies) {
      if (!assetKeys.has(dependency) && !zoneIds.has(dependency)) {
        warnings.push(
          `zones[${index}].dependencies references unknown key: ${dependency}`,
        );
      }
    }
  }
}

/**
 * Validate a manifest against Workstream A's envelope plus the content
 * metadata rules. Returns errors and warnings instead of throwing so callers
 * can report every problem at once.
 */
export function validateManifest(manifest, { allowEmpty = true } = {}) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(manifest)) {
    return { errors: ["manifest must be an object."], warnings };
  }
  for (const field of Object.keys(manifest)) {
    if (!MANIFEST_FIELDS.has(field)) {
      warnings.push(`manifest has an unknown field: ${field}`);
    }
  }
  if (manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${MANIFEST_SCHEMA_VERSION}.`);
  }
  if (
    !isNonEmptyStringValue(manifest.id) ||
    !/^[a-z0-9][a-z0-9._-]*$/.test(manifest.id)
  ) {
    errors.push("id must be a lowercase manifest identifier.");
  }
  if (
    typeof manifest.buildId !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(manifest.buildId)
  ) {
    errors.push("buildId must be sha256:<64 lowercase hex characters>.");
  }
  if (!isSafeBaseUrl(manifest.baseUrl)) {
    errors.push(
      `baseUrl must be an absolute site path ending in / (default ${DEFAULT_BASE_URL}).`,
    );
  }

  const assetKeys = new Set();
  if (!Array.isArray(manifest.assets)) {
    errors.push("assets must be an array.");
  } else {
    if (manifest.assets.length === 0) {
      if (allowEmpty) {
        warnings.push("manifest has no assets.");
      } else {
        errors.push("manifest has no assets.");
      }
    }
    const seenUrls = new Set();
    for (let index = 0; index < manifest.assets.length; index += 1) {
      validateAsset(
        manifest.assets[index],
        index,
        assetKeys,
        seenUrls,
        errors,
        warnings,
      );
    }
  }

  if (!Array.isArray(manifest.zones)) {
    errors.push("zones must be an array.");
  } else {
    validateZones(manifest.zones, assetKeys, errors, warnings);
  }

  if (
    Array.isArray(manifest.assets) &&
    manifest.assets.every(
      (asset) =>
        isPlainObject(asset) &&
        typeof asset.key === "string" &&
        typeof asset.url === "string" &&
        Number.isInteger(asset.bytes) &&
        typeof asset.sha256 === "string",
    )
  ) {
    const expected = computeBuildId(manifest.assets);
    if (manifest.buildId !== expected) {
      errors.push(
        `buildId does not match asset hashes (expected ${expected}).`,
      );
    }
  }

  return { errors, warnings };
}
