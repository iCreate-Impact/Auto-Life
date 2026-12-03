import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { sha256File } from "./hash.mjs";
import {
  assetsRoot,
  isSafeAssetUrl,
  isSafeBaseUrl,
  resolveAssetPath,
} from "./paths.mjs";
import {
  computeBuildId,
  DEFAULT_BASE_URL,
  DEFAULT_MANIFEST_ID,
  MANIFEST_SCHEMA_VERSION,
} from "./manifest-constants.mjs";
import { validateManifest } from "./manifest-validation.mjs";

export function createManifest({
  id = DEFAULT_MANIFEST_ID,
  baseUrl = DEFAULT_BASE_URL,
  assets = [],
  zones = [],
} = {}) {
  const sortedAssets = [...assets].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
  );
  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    id,
    buildId: computeBuildId(sortedAssets),
    baseUrl,
    assets: sortedAssets,
    zones: [...zones],
  };
  const result = validateManifest(manifest, { allowEmpty: true });
  if (result.errors.length > 0) {
    throw new Error(
      `Cannot create invalid manifest:\n${result.errors
        .map((error) => `  - ${error}`)
        .join("\n")}`,
    );
  }
  return manifest;
}

export async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

export async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function readManifest(filePath) {
  return readJson(filePath);
}

export async function writeManifest(filePath, manifest) {
  await writeJson(filePath, manifest);
}

export async function loadRegistry(registryPath) {
  const registry = await readJson(registryPath);
  if (registry.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    throw new Error(
      `Asset registry schemaVersion must be ${MANIFEST_SCHEMA_VERSION}.`,
    );
  }
  if (typeof registry.id !== "string" || registry.id.length === 0) {
    throw new Error("Asset registry id is required.");
  }
  if (!isSafeBaseUrl(registry.baseUrl)) {
    throw new Error(`Asset registry baseUrl is unsafe: ${registry.baseUrl}`);
  }
  if (!Array.isArray(registry.assets)) {
    throw new Error("Asset registry assets must be an array.");
  }
  if (!Array.isArray(registry.zones)) {
    throw new Error("Asset registry zones must be an array.");
  }
  if (
    registry.allowUnregistered !== undefined &&
    !Array.isArray(registry.allowUnregistered)
  ) {
    throw new Error("Asset registry allowUnregistered must be an array.");
  }
  return registry;
}

/**
 * Turn the checked-in registry into the public manifest. File sizes and hashes
 * are always recomputed from bytes on disk, never trusted from the registry.
 */
export async function buildManifestFromRegistry(registryPath) {
  const registry = await loadRegistry(registryPath);
  const seenKeys = new Set();
  const seenPaths = new Set();
  const assets = [];

  for (const entry of registry.assets) {
    for (const field of ["key", "kind", "path", "mimeType"]) {
      if (typeof entry[field] !== "string" || entry[field].length === 0) {
        throw new Error(
          `Registry asset ${entry.key ?? "<unknown>"} is missing ${field}.`,
        );
      }
    }
    if (seenKeys.has(entry.key)) {
      throw new Error(`Duplicate registry asset key: ${entry.key}`);
    }
    seenKeys.add(entry.key);
    if (!isSafeAssetUrl(entry.path)) {
      throw new Error(`Registry asset path is unsafe: ${entry.path}`);
    }
    if (seenPaths.has(entry.path)) {
      throw new Error(`Duplicate registry asset path: ${entry.path}`);
    }
    seenPaths.add(entry.path);

    const absolutePath = resolveAssetPath(entry.path);
    const fileStat = await stat(absolutePath);
    if (!fileStat.isFile()) {
      throw new Error(`Registry asset is not a file: ${entry.path}`);
    }
    if (fileStat.size <= 0) {
      throw new Error(`Registry asset is empty: ${entry.path}`);
    }

    assets.push({
      key: entry.key,
      kind: entry.kind,
      url: entry.path,
      mimeType: entry.mimeType,
      bytes: fileStat.size,
      sha256: await sha256File(absolutePath),
      meta: entry.meta ?? {},
    });
  }

  return createManifest({
    id: registry.id,
    baseUrl: registry.baseUrl,
    assets,
    zones: registry.zones,
  });
}

/** Walk the public asset folder for files that the registry does not mention. */
export async function listUnregisteredFiles(registry) {
  const { readdir } = await import("node:fs/promises");
  const registered = new Set(
    registry.assets.map((entry) => entry.path.split("/").join(path.sep)),
  );
  const allowed = new Set(
    (registry.allowUnregistered ?? []).map((entry) =>
      entry.split("/").join(path.sep),
    ),
  );
  allowed.add("manifest.json");

  const found = [];
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      const relative = path.relative(assetsRoot, absolutePath);
      if (entry.isDirectory()) {
        await walk(absolutePath);
      } else if (
        entry.isFile() &&
        !registered.has(relative) &&
        !allowed.has(relative) &&
        !entry.name.startsWith(".")
      ) {
        found.push(relative.split(path.sep).join("/"));
      }
    }
  }
  await walk(assetsRoot);
  return found.sort();
}
