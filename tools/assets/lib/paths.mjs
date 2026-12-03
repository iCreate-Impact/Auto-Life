import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Repository paths. Everything is resolved from this file so the scripts work
 * from any current directory on Windows, macOS, and Linux.
 */
export const repoRoot = path.resolve(
  fileURLToPath(new URL("../../..", import.meta.url)),
);

export const toolsRoot = path.join(repoRoot, "tools", "assets");
export const publicRoot = path.join(repoRoot, "apps", "web", "public");
export const assetsRoot = path.join(publicRoot, "assets");
export const manifestPath = path.join(assetsRoot, "manifest.json");
export const registryPath = path.join(
  toolsRoot,
  "config",
  "asset-registry.json",
);
export const budgetsPath = path.join(toolsRoot, "config", "budgets.json");
export const carsConfigPath = path.join(toolsRoot, "config", "cars.json");
export const workRoot = path.join(os.tmpdir(), "auto-life-assets");

/** Convert a native path to the forward-slash form used in manifests. */
export function toPosixPath(value) {
  return value.split(path.sep).join("/");
}

/** Base URLs are absolute site paths that always end in a slash. */
export function isSafeBaseUrl(value) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    !value.endsWith("/")
  ) {
    return false;
  }
  if (value.includes("\\") || value.includes("?") || value.includes("#")) {
    return false;
  }
  if (value.includes("//")) {
    return false;
  }
  return (
    value
      .split("/")
      .filter(Boolean)
      .every((segment) => segment !== "." && segment !== "..") &&
    /^\/[A-Za-z0-9._/-]*\/$/.test(value)
  );
}

/**
 * Asset URLs are relative to `baseUrl`, use forward slashes, and may not
 * escape the asset root.
 */
export function isSafeAssetUrl(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 256) {
    return false;
  }
  if (value.startsWith("/") || value.endsWith("/")) {
    return false;
  }
  if (value.includes("\\") || value.includes("?") || value.includes("#")) {
    return false;
  }
  if (value.includes("//")) {
    return false;
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(value)) {
    return false;
  }
  return value
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** Convert a safe asset URL to an absolute path inside `apps/web/public/assets`. */
export function resolveAssetPath(assetUrl) {
  if (!isSafeAssetUrl(assetUrl)) {
    throw new Error(`Unsafe asset URL: ${JSON.stringify(assetUrl)}`);
  }
  const resolved = path.resolve(assetsRoot, ...assetUrl.split("/"));
  const relative = path.relative(assetsRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Asset URL escapes the asset root: ${assetUrl}`);
  }
  return resolved;
}

export async function ensureDir(directory) {
  await mkdir(directory, { recursive: true });
}

/** Convert an absolute path inside the asset root to a manifest URL. */
export function toAssetUrl(absolutePath) {
  const relative = path.relative(assetsRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path is outside the asset root: ${absolutePath}`);
  }
  return toPosixPath(relative);
}
