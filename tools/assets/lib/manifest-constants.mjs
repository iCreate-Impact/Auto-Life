import { createHash } from "node:crypto";

export const MANIFEST_SCHEMA_VERSION = 1;
export const DEFAULT_MANIFEST_ID = "phase1-content";
export const DEFAULT_BASE_URL = "/assets/";

export const MANIFEST_KINDS = Object.freeze([
  "car-model",
  "track-model",
  "texture",
  "audio",
  "environment",
  "ui",
]);

export const ASSET_KINDS = new Set(MANIFEST_KINDS);

/**
 * Build id is a pure function of the sorted asset hashes. Timestamps are
 * intentionally excluded so identical content produces identical manifests.
 */
export function computeBuildId(assets) {
  const hash = createHash("sha256");
  for (const asset of [...assets].sort((a, b) => a.key.localeCompare(b.key))) {
    hash.update(
      `${asset.key}\u0000${asset.url}\u0000${asset.bytes}\u0000${asset.sha256}\u0000`,
      "utf8",
    );
  }
  return `sha256:${hash.digest("hex")}`;
}
