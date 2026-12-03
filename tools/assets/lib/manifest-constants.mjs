export const MANIFEST_SCHEMA_VERSION = 1;
export const DEFAULT_MANIFEST_ID = "phase1-content";
export const DEFAULT_BASE_URL = "/assets/";

/**
 * A's phase1-core manifest kinds. Car and track GLBs both use `model`;
 * `meta.wheelNodes`/paint fields identify a car and `meta.group` carries the
 * content group (for example `car.kestrel-240` or `track.solaria-gp`).
 */
export const MANIFEST_KINDS = Object.freeze([
  "model",
  "texture",
  "audio",
  "data",
  "font",
  "environment",
]);

export const ASSET_KINDS = new Set(MANIFEST_KINDS);

export const ZONE_KINDS = Object.freeze(["track", "car", "ui", "audio"]);

/**
 * Build id is a pure function of the sorted asset keys and SHA-256 hashes.
 * This matches computeAssetManifestBuildId() in
 * packages/shared/src/assetManifest.ts: FNV-1a 64-bit over
 * `key + NUL + sha256`, joined by newlines. There is no timestamp.
 */
export function computeBuildId(assets) {
  const sorted = [...assets].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
  );
  const payload = sorted
    .map((asset) => `${asset.key}\u0000${asset.sha256}`)
    .join("\n");
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= BigInt(payload.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
