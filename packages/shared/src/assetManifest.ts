/**
 * Asset manifest v1, merged with B's content plan.
 *
 * The manifest is deterministic: no generatedAt. buildId is derived from the
 * sorted asset keys and their sha256 values, so identical inputs produce an
 * identical manifest. The buildId is an identity, not an integrity signature.
 */

import type { CarWheelId, Vec3 } from "./carDefinition";
import { CAR_WHEEL_IDS } from "./carDefinition";

export const ASSET_MANIFEST_SCHEMA_VERSION = 1;

export type AssetKind =
  | "model"
  | "texture"
  | "audio"
  | "data"
  | "font"
  | "environment";
export type AssetZoneKind = "track" | "car" | "ui" | "audio";

export interface AssetBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

export interface AssetMeta {
  readonly lod?: number;
  readonly group?: string;
  readonly triangles?: number;
  readonly drawCalls?: number;
  readonly boundsM?: AssetBounds;
  readonly paintMaterial?: string;
  readonly liveryMaterial?: string;
  /** Exact wheel ids: frontLeft, frontRight, rearLeft, rearRight. */
  readonly wheelNodes?: Readonly<Partial<Record<CarWheelId, string>>>;
  readonly loopStartSeconds?: number;
  readonly loopEndSeconds?: number;
  readonly rpmMin?: number;
  readonly rpmMax?: number;
  readonly channels?: number;
  readonly sampleRateHz?: number;
}

export interface AssetEntry {
  readonly key: string;
  readonly kind: AssetKind;
  readonly url: string;
  readonly mimeType: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly meta?: AssetMeta;
}

export interface AssetZone {
  readonly id: string;
  readonly kind: AssetZoneKind;
  readonly assetKeys: readonly string[];
  readonly boundsM?: AssetBounds;
}

export interface AssetManifest {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly buildId: string;
  readonly baseUrl: string;
  readonly assets: readonly AssetEntry[];
  readonly zones: readonly AssetZone[];
}

export function validateAssetManifest(input: unknown): AssetManifest {
  const root = asObject(input, "manifest");
  const schemaVersion = readInteger(
    root,
    "schemaVersion",
    "manifest.schemaVersion",
  );
  if (schemaVersion !== ASSET_MANIFEST_SCHEMA_VERSION) {
    throw new Error(
      `manifest.schemaVersion: expected ${ASSET_MANIFEST_SCHEMA_VERSION}, got ${schemaVersion}.`,
    );
  }
  if (root.generatedAt !== undefined) {
    throw new Error(
      "manifest.generatedAt: remove it; buildId is derived from the asset hashes.",
    );
  }
  const id = readString(root, "id", "manifest.id");
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error("manifest.id: use lowercase letters, digits and hyphens.");
  }
  const buildId = readString(root, "buildId", "manifest.buildId");
  const baseUrl = readString(root, "baseUrl", "manifest.baseUrl");
  if (baseUrl.includes("..")) {
    throw new Error("manifest.baseUrl: must not contain '..'.");
  }

  const assets = asArray(root.assets, "manifest.assets").map((value, index) =>
    validateAsset(value, `manifest.assets[${index}]`),
  );
  const assetKeys = new Set<string>();
  for (const asset of assets) {
    if (assetKeys.has(asset.key)) {
      throw new Error(`manifest.assets: duplicate key ${asset.key}.`);
    }
    assetKeys.add(asset.key);
  }

  const zones = asArray(root.zones, "manifest.zones").map((value, index) =>
    validateZone(value, `manifest.zones[${index}]`),
  );
  const zoneIds = new Set<string>();
  for (const zone of zones) {
    if (zoneIds.has(zone.id)) {
      throw new Error(`manifest.zones: duplicate id ${zone.id}.`);
    }
    zoneIds.add(zone.id);
    for (const assetKey of zone.assetKeys) {
      if (!assetKeys.has(assetKey)) {
        throw new Error(
          `manifest.zones.${zone.id}: unknown asset key ${assetKey}.`,
        );
      }
    }
  }

  const expectedBuildId = computeAssetManifestBuildId(assets);
  if (buildId !== expectedBuildId) {
    throw new Error(
      `manifest.buildId: expected ${expectedBuildId} from asset hashes, got ${buildId}.`,
    );
  }

  return {
    schemaVersion: ASSET_MANIFEST_SCHEMA_VERSION,
    id,
    buildId,
    baseUrl,
    assets,
    zones,
  };
}

export function computeAssetManifestBuildId(
  assets: readonly Pick<AssetEntry, "key" | "sha256">[],
): string {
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

function validateAsset(input: unknown, path: string): AssetEntry {
  const root = asObject(input, path);
  const key = readString(root, "key", `${path}.key`);
  if (!/^[a-z0-9-]+$/.test(key)) {
    throw new Error(`${path}.key: use lowercase letters, digits and hyphens.`);
  }
  const kind = readEnum(
    root,
    "kind",
    ["model", "texture", "audio", "data", "font", "environment"] as const,
    `${path}.kind`,
  );
  const url = readString(root, "url", `${path}.url`);
  if (
    url.startsWith("/") ||
    url.startsWith("\\") ||
    url.includes("..") ||
    /^[a-z]+:/i.test(url)
  ) {
    throw new Error(`${path}.url: expected a relative asset URL.`);
  }
  const mimeType = readString(root, "mimeType", `${path}.mimeType`);
  const bytes = readInteger(root, "bytes", `${path}.bytes`, 0);
  const sha256 = readString(root, "sha256", `${path}.sha256`);
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`${path}.sha256: expected 64 lowercase hex characters.`);
  }
  const meta =
    root.meta === undefined
      ? undefined
      : validateMeta(asObject(root.meta, `${path}.meta`), `${path}.meta`);

  return {
    key,
    kind,
    url,
    mimeType,
    bytes,
    sha256,
    ...(meta ? { meta } : {}),
  };
}

function validateMeta(
  input: Record<string, unknown>,
  path: string,
): AssetMeta {
  const meta: {
    lod?: number;
    group?: string;
    triangles?: number;
    drawCalls?: number;
    boundsM?: AssetBounds;
    paintMaterial?: string;
    liveryMaterial?: string;
    wheelNodes?: Readonly<Partial<Record<CarWheelId, string>>>;
    loopStartSeconds?: number;
    loopEndSeconds?: number;
    rpmMin?: number;
    rpmMax?: number;
    channels?: number;
    sampleRateHz?: number;
  } = {};

  if (input.lod !== undefined) {
    meta.lod = readInteger(input, "lod", `${path}.lod`, 0, 20);
  }
  if (input.group !== undefined) {
    meta.group = readString(input, "group", `${path}.group`);
  }
  if (input.triangles !== undefined) {
    meta.triangles = readInteger(
      input,
      "triangles",
      `${path}.triangles`,
      0,
    );
  }
  if (input.drawCalls !== undefined) {
    meta.drawCalls = readInteger(input, "drawCalls", `${path}.drawCalls`, 0);
  }
  if (input.boundsM !== undefined) {
    meta.boundsM = readBounds(input.boundsM, `${path}.boundsM`);
  }
  if (input.paintMaterial !== undefined) {
    meta.paintMaterial = readString(
      input,
      "paintMaterial",
      `${path}.paintMaterial`,
    );
  }
  if (input.liveryMaterial !== undefined) {
    meta.liveryMaterial = readString(
      input,
      "liveryMaterial",
      `${path}.liveryMaterial`,
    );
  }
  if (input.wheelNodes !== undefined) {
    const wheelInput = asObject(input.wheelNodes, `${path}.wheelNodes`);
    const keys = Object.keys(wheelInput);
    if (
      keys.length !== CAR_WHEEL_IDS.length ||
      CAR_WHEEL_IDS.some((wheelId) => !keys.includes(wheelId)) ||
      keys.some((key) => !CAR_WHEEL_IDS.includes(key as CarWheelId))
    ) {
      throw new Error(
        `${path}.wheelNodes: expected exactly ${CAR_WHEEL_IDS.join(", ")}.`,
      );
    }
    meta.wheelNodes = Object.fromEntries(
      CAR_WHEEL_IDS.map((wheelId) => [
        wheelId,
        readString(wheelInput, wheelId, `${path}.wheelNodes.${wheelId}`),
      ]),
    ) as Record<CarWheelId, string>;
  }
  if (input.loopStartSeconds !== undefined || input.loopEndSeconds !== undefined) {
    const loopStartSeconds = readNumber(
      input,
      "loopStartSeconds",
      `${path}.loopStartSeconds`,
      0,
    );
    const loopEndSeconds = readNumber(
      input,
      "loopEndSeconds",
      `${path}.loopEndSeconds`,
      loopStartSeconds + Number.EPSILON,
    );
    meta.loopStartSeconds = loopStartSeconds;
    meta.loopEndSeconds = loopEndSeconds;
  }
  if (input.rpmMin !== undefined || input.rpmMax !== undefined) {
    const rpmMin = readNumber(input, "rpmMin", `${path}.rpmMin`, 0);
    const rpmMax = readNumber(input, "rpmMax", `${path}.rpmMax`, rpmMin + 1);
    meta.rpmMin = rpmMin;
    meta.rpmMax = rpmMax;
  }
  if (input.channels !== undefined) {
    meta.channels = readInteger(input, "channels", `${path}.channels`, 1, 8);
  }
  if (input.sampleRateHz !== undefined) {
    meta.sampleRateHz = readInteger(
      input,
      "sampleRateHz",
      `${path}.sampleRateHz`,
      8000,
      192000,
    );
  }

  return meta;
}

function validateZone(input: unknown, path: string): AssetZone {
  const root = asObject(input, path);
  const id = readString(root, "id", `${path}.id`);
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error(`${path}.id: use lowercase letters, digits and hyphens.`);
  }
  const kind = readEnum(
    root,
    "kind",
    ["track", "car", "ui", "audio"] as const,
    `${path}.kind`,
  );
  const assetKeys = asArray(root.assetKeys, `${path}.assetKeys`).map(
    (value, index) => {
      if (typeof value !== "string" || value.length === 0) {
        throw new Error(`${path}.assetKeys[${index}]: expected a string.`);
      }
      return value;
    },
  );
  const boundsM =
    root.boundsM === undefined
      ? undefined
      : readBounds(root.boundsM, `${path}.boundsM`);
  return {
    id,
    kind,
    assetKeys,
    ...(boundsM ? { boundsM } : {}),
  };
}

function readBounds(input: unknown, path: string): AssetBounds {
  const root = asObject(input, path);
  const min = readVec3(root, "min", `${path}.min`);
  const max = readVec3(root, "max", `${path}.max`);
  if (min.some((value, index) => value >= max[index])) {
    throw new Error(`${path}: min must be smaller than max on every axis.`);
  }
  return { min, max };
}

function asObject(
  input: unknown,
  path: string,
): Record<string, unknown> {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new Error(`${path}: expected an object.`);
  }
  return input as Record<string, unknown>;
}

function asArray(input: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(input)) {
    throw new Error(`${path}: expected an array.`);
  }
  return input;
}

function readString(
  input: Record<string, unknown>,
  key: string,
  path: string,
): string {
  const value = input[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${path}: expected a non-empty string.`);
  }
  return value;
}

function readNumber(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  const value = input[key];
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${path}: expected a finite number from ${min} to ${max}.`);
  }
  return value;
}

function readInteger(
  input: Record<string, unknown>,
  key: string,
  path: string,
  min = -Infinity,
  max = Infinity,
): number {
  const value = readNumber(input, key, path, min, max);
  if (!Number.isInteger(value)) {
    throw new Error(`${path}: expected an integer.`);
  }
  return value;
}

function readVec3(
  input: Record<string, unknown>,
  key: string,
  path: string,
): Vec3 {
  const value = asArray(input[key], path);
  if (value.length !== 3) {
    throw new Error(`${path}: expected three numbers.`);
  }
  return [
    readFinite(value[0], `${path}[0]`),
    readFinite(value[1], `${path}[1]`),
    readFinite(value[2], `${path}[2]`),
  ];
}

function readFinite(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${path}: expected a finite number.`);
  }
  return value;
}

function readEnum<const T extends readonly string[]>(
  input: Record<string, unknown>,
  key: string,
  allowed: T,
  path: string,
): T[number] {
  const value = input[key];
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new Error(`${path}: expected one of ${allowed.join(", ")}.`);
  }
  return value as T[number];
}
