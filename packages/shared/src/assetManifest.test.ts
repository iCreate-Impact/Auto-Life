import { describe, expect, it } from "vitest";

import {
  computeAssetManifestBuildId,
  validateAssetManifest,
  type AssetEntry,
} from "./assetManifest";

function assets(): AssetEntry[] {
  return [
    {
      key: "kestrel-body",
      kind: "model",
      url: "cars/kestrel/body.glb",
      mimeType: "model/gltf-binary",
      bytes: 2048,
      sha256: "a".repeat(64),
      meta: {
        lod: 0,
        group: "kestrel",
        triangles: 42_000,
        drawCalls: 8,
        boundsM: { min: [-1, 0, -2.2], max: [1, 1.4, 2.2] },
        paintMaterial: "paint",
        liveryMaterial: "livery",
        wheelNodes: {
          frontLeft: "wheel_fl",
          frontRight: "wheel_fr",
          rearLeft: "wheel_rl",
          rearRight: "wheel_rr",
        },
      },
    },
    {
      key: "engine-loop",
      kind: "audio",
      url: "audio/engine-loop.ogg",
      mimeType: "audio/ogg",
      bytes: 1024,
      sha256: "b".repeat(64),
      meta: {
        loopStartSeconds: 0.2,
        loopEndSeconds: 1.8,
        rpmMin: 800,
        rpmMax: 7200,
        channels: 1,
        sampleRateHz: 48_000,
      },
    },
  ];
}

function manifestInput(): Record<string, unknown> {
  const assetList = assets();
  return {
    schemaVersion: 1,
    id: "phase1-content",
    buildId: computeAssetManifestBuildId(assetList),
    baseUrl: "/assets/",
    assets: assetList,
    zones: [
      {
        id: "kestrel",
        kind: "car",
        assetKeys: ["kestrel-body", "engine-loop"],
        boundsM: { min: [-1, 0, -2.2], max: [1, 1.4, 2.2] },
      },
    ],
  };
}

describe("asset manifest", () => {
  it("accepts B's model and audio metadata", () => {
    const manifest = validateAssetManifest(manifestInput());
    expect(manifest.assets).toHaveLength(2);
    expect(manifest.assets[0].meta?.wheelNodes?.frontLeft).toBe("wheel_fl");
    expect(manifest.assets[1].meta?.loopEndSeconds).toBe(1.8);
    expect(manifest.zones[0].assetKeys).toContain("kestrel-body");
  });

  it("derives a stable build id from sorted asset hashes", () => {
    const forward = computeAssetManifestBuildId(assets());
    const reversed = computeAssetManifestBuildId([...assets()].reverse());
    expect(forward).toBe(reversed);
    expect(forward).toMatch(/^[0-9a-f]{16}$/);
  });

  it("rejects generatedAt", () => {
    const input = { ...manifestInput(), generatedAt: "2026-01-01T00:00:00Z" };
    expect(() => validateAssetManifest(input)).toThrow(/generatedAt/);
  });

  it("rejects short wheel ids", () => {
    const input = manifestInput();
    const assetList = input.assets as Array<Record<string, unknown>>;
    const meta = assetList[0].meta as Record<string, unknown>;
    meta.wheelNodes = {
      FL: "wheel_fl",
      FR: "wheel_fr",
      RL: "wheel_rl",
      RR: "wheel_rr",
    };
    expect(() => validateAssetManifest(input)).toThrow(/wheelNodes/);
  });

  it("rejects a manifest whose build id does not match its assets", () => {
    const input = { ...manifestInput(), buildId: "0000000000000000" };
    expect(() => validateAssetManifest(input)).toThrow(/buildId/);
  });

  it("rejects a parent-directory asset URL", () => {
    const input = manifestInput();
    const assetList = input.assets as Array<Record<string, unknown>>;
    assetList[0].url = "../outside.glb";
    expect(() => validateAssetManifest(input)).toThrow(/relative asset URL/);
  });

  it("rejects a zone that references an unknown asset", () => {
    const input = manifestInput();
    const zones = input.zones as Array<Record<string, unknown>>;
    zones[0].assetKeys = ["missing"];
    expect(() => validateAssetManifest(input)).toThrow(/unknown asset key/);
  });
});
