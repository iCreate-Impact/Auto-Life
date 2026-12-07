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

import { CarVisual, type CarVisualLike } from "./carVisual";
import { LoadedCarVisual } from "./loadedCarVisual";
import type { CarAssetInfo } from "./types";

const MANIFEST_URL = "/assets/manifest.json";
const BASIS_TRANSCODER_PATH = "/basis/";
const CAR_ID = PROTOTYPE_CAR_DEFINITION.id;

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

function placeholderInfo(buildId: string | null): CarAssetInfo {
  return {
    source: "placeholder",
    key: null,
    lod: null,
    buildId,
    wheelNodes: [],
    wheelTranslations: {},
    triangles: null,
  };
}

async function fetchManifest(): Promise<AssetManifest> {
  const response = await fetch(MANIFEST_URL, { cache: "no-cache" });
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
 * Load the manifest-selected Kestrel LOD. A missing manifest or car entry
 * falls back to the procedural placeholder so local dev can boot without a
 * built asset bundle; a present entry that fails to load is a hard error.
 */
export async function loadCarVisual(
  renderer: WebGPURenderer,
): Promise<LoadedCarResult> {
  let manifest: AssetManifest | null = null;
  try {
    manifest = await fetchManifest();
  } catch (error) {
    console.warn(
      `[assets] ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const asset = manifest ? selectCarLod(manifest, CAR_ID, 0) : null;
  if (!manifest || !asset) {
    return {
      visual: new CarVisual(),
      info: placeholderInfo(manifest?.buildId ?? null),
    };
  }

  const wheelNodes = readWheelNodes(asset);
  const ktx2Loader = new KTX2Loader()
    .setTranscoderPath(BASIS_TRANSCODER_PATH)
    .setWorkerLimit(1)
    .detectSupport(renderer);
  const loader = new GLTFLoader()
    .setKTX2Loader(ktx2Loader)
    .setMeshoptDecoder(MeshoptDecoder);

  try {
    const gltf = await loader.loadAsync(`${manifest.baseUrl}${asset.url}`);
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
