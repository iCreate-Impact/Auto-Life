import {
  CAR_WHEEL_IDS,
  PROTOTYPE_CAR_DEFINITION,
  validateAssetManifest,
  type AssetEntry,
  type AssetManifest,
  type CarWheelId,
} from "@auto-life/shared";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { WebGPURenderer } from "three/webgpu";

import { fetchVerifiedAsset } from "./assetFetch";
import { CarVisual, type CarVisualLike } from "./carVisual";
import { LoadedCarVisual } from "./loadedCarVisual";
import type { CarAssetInfo } from "./types";

const MANIFEST_URL = "/assets/manifest.json";
const BASIS_TRANSCODER_PATH = "/basis/";
const CAR_ID = PROTOTYPE_CAR_DEFINITION.id;
const DEFAULT_TIMEOUT_MS = 20_000;

export interface CarAssetLoadProgress {
  /** `manifest` is indeterminate; `model` reports decoded-byte progress. */
  readonly phase: "manifest" | "model";
  readonly fraction: number | null;
  readonly label: string;
}

export interface LoadCarVisualOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: CarAssetLoadProgress) => void;
}

export interface LoadedCarResult {
  readonly visual: CarVisualLike;
  readonly info: CarAssetInfo;
}

export function selectCarLod(
  manifest: AssetManifest,
  carId: string,
  lod = 0,
): AssetEntry | null {
  const group = `car.${carId}`;
  return (
    manifest.assets.find(
      (asset) =>
        asset.kind === "model" &&
        asset.meta?.group === group &&
        asset.meta?.lod === lod,
    ) ?? null
  );
}

function placeholderInfo(
  buildId: string | null,
  reason?: string,
): CarAssetInfo {
  return {
    source: "placeholder",
    key: null,
    lod: null,
    buildId,
    wheelNodes: [],
    wheelTranslations: {},
    triangles: null,
    ...(reason ? { fallbackReason: reason } : {}),
  };
}

async function fetchManifest(signal?: AbortSignal): Promise<AssetManifest> {
  const response = await fetch(MANIFEST_URL, {
    cache: "no-cache",
    signal,
  });
  if (!response.ok) {
    throw new Error(
      `Asset manifest request failed: ${response.status} ${response.statusText}`,
    );
  }
  return validateAssetManifest(await response.json());
}

function readWheelNodes(
  asset: AssetEntry,
): Record<CarWheelId, string> {
  const wheelNodes = asset.meta?.wheelNodes;
  if (!wheelNodes) {
    throw new Error(`Car asset ${asset.key} has no wheelNodes metadata.`);
  }
  const resolved = {} as Record<CarWheelId, string>;
  for (const wheelId of CAR_WHEEL_IDS) {
    const nodeName = wheelNodes[wheelId];
    if (!nodeName) {
      throw new Error(
        `Car asset ${asset.key} is missing wheel node ${wheelId}.`,
      );
    }
    resolved[wheelId] = nodeName;
  }
  return resolved;
}

/**
 * Load the highest-detail manifest LOD that verifies and decodes, falling back
 * to the next LOD and finally to the procedural placeholder. The fallback is
 * reported in `CarAssetInfo` so a boot test cannot mistake it for the real car.
 */
export async function loadCarVisual(
  renderer: WebGPURenderer,
  options: LoadCarVisualOptions = {},
): Promise<LoadedCarResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  options.onProgress?.({
    phase: "manifest",
    fraction: null,
    label: "Asset manifest",
  });

  let manifest: AssetManifest;
  try {
    manifest = await fetchManifest(options.signal);
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[assets] ${message}`);
    return {
      visual: new CarVisual(),
      info: placeholderInfo(null, message),
    };
  }

  let lastError: Error | null = null;
  for (const lod of [0, 1, 2]) {
    const asset = selectCarLod(manifest, CAR_ID, lod);
    if (!asset) {
      continue;
    }
    try {
      const result = await loadCarLod(
        renderer,
        manifest,
        asset,
        options,
        timeoutMs,
      );
      options.onProgress?.({
        phase: "model",
        fraction: 1,
        label: `${asset.key} ready`,
      });
      return result;
    } catch (error) {
      if (options.signal?.aborted) {
        throw error;
      }
      lastError = error instanceof Error ? error : new Error(String(error));
      console.warn(
        `[assets] ${asset.key} failed: ${lastError.message}; trying next LOD.`,
      );
    }
  }

  const reason = lastError?.message ?? "No Kestrel LOD in the asset manifest.";
  return {
    visual: new CarVisual(),
    info: placeholderInfo(manifest.buildId, reason),
  };
}

async function loadCarLod(
  renderer: WebGPURenderer,
  manifest: AssetManifest,
  asset: AssetEntry,
  options: LoadCarVisualOptions,
  timeoutMs: number,
): Promise<LoadedCarResult> {
  const wheelNodes = readWheelNodes(asset);
  const ktx2Loader = new KTX2Loader()
    .setTranscoderPath(BASIS_TRANSCODER_PATH)
    .setWorkerLimit(1)
    .detectSupport(renderer);
  const loader = new GLTFLoader()
    .setKTX2Loader(ktx2Loader)
    .setMeshoptDecoder(MeshoptDecoder);
  const url = `${manifest.baseUrl}${asset.url}?v=${manifest.buildId}`;

  try {
    const bytes = await fetchVerifiedAsset(url, asset, {
      signal: options.signal,
      timeoutMs,
      onProgress: (progress) => {
        options.onProgress?.({
          phase: "model",
          fraction: progress.fraction,
          label: asset.key,
        });
      },
    });
    const gltf = await loader.parseAsync(bytes, `${manifest.baseUrl}${asset.url}`);
    const visual = new LoadedCarVisual({
      scene: gltf.scene,
      car: PROTOTYPE_CAR_DEFINITION,
      wheelNodes,
    });
    return {
      visual,
      info: {
        source: "glb",
        key: asset.key,
        lod: asset.meta?.lod ?? null,
        buildId: manifest.buildId,
        wheelNodes: CAR_WHEEL_IDS.map((wheelId) => wheelNodes[wheelId]),
        wheelTranslations: visual.getWheelTranslations(),
        triangles: asset.meta?.triangles ?? null,
      },
    };
  } finally {
    ktx2Loader.dispose();
  }
}
