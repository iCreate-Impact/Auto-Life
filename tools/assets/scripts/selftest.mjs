import assert from "node:assert/strict";
import process from "node:process";

import { isMainModule } from "../lib/cli.mjs";
import { checkBudgets, loadBudgets } from "../lib/budgets.mjs";
import { log } from "../lib/log.mjs";
import { createManifest } from "../lib/manifest.mjs";
import { validateManifest } from "../lib/manifest-validation.mjs";
import { budgetsPath } from "../lib/paths.mjs";

const WHEEL_NODES = {
  frontLeft: "frontLeft",
  frontRight: "frontRight",
  rearLeft: "rearLeft",
  rearRight: "rearRight",
};

function carAsset(overrides = {}) {
  const { meta: metaOverrides, ...rest } = overrides;
  return {
    key: "car.kestrel-240.lod0",
    kind: "car-model",
    url: "cars/kestrel-240/kestrel-240.lod0.glb",
    mimeType: "model/gltf-binary",
    bytes: 1_500_000,
    sha256: "a".repeat(64),
    meta: {
      carId: "kestrel-240",
      group: "car.kestrel-240",
      lod: 0,
      wheelNodes: WHEEL_NODES,
      paintMaterial: "paint",
      liveryMaterial: "livery",
      triangles: 32000,
      drawCalls: 4,
      boundsM: { min: [-1, 0, -2], max: [1, 1, 2] },
      ...metaOverrides,
    },
    ...rest,
  };
}

let failures = 0;
let passes = 0;

function test(name, fn) {
  try {
    fn();
    passes += 1;
    log.ok(name);
  } catch (error) {
    failures += 1;
    log.error(`${name}: ${error instanceof Error ? error.message : error}`);
  }
}

function expectError(manifest, pattern) {
  const result = validateManifest(manifest, { allowEmpty: true });
  assert.ok(
    result.errors.some((error) => error.includes(pattern)),
    `expected an error containing ${JSON.stringify(pattern)}, got ${JSON.stringify(
      result.errors,
    )}`,
  );
}

async function main() {
  const budgets = await loadBudgets(budgetsPath);
  log.step("Manifest and budget self-tests");

  test("empty manifest is valid and deterministic", () => {
    const first = createManifest();
    const second = createManifest();
    assert.equal(first.buildId, second.buildId);
    assert.deepEqual(Object.keys(first), [
      "schemaVersion",
      "id",
      "buildId",
      "baseUrl",
      "assets",
      "zones",
    ]);
    assert.equal(first.generatedAt, undefined);
  });

  test("valid car manifest passes validation", () => {
    const manifest = createManifest({ assets: [carAsset()] });
    const result = validateManifest(manifest);
    assert.deepEqual(result.errors, []);
  });

  test("build id is independent of asset order", () => {
    const a = carAsset();
    const b = {
      ...carAsset(),
      key: "car.kestrel-240.lod1",
      url: "cars/kestrel-240/kestrel-240.lod1.glb",
      bytes: 700_000,
      sha256: "b".repeat(64),
      meta: { ...carAsset().meta, lod: 1, triangles: 12000, drawCalls: 2 },
    };
    assert.equal(
      createManifest({ assets: [a, b] }).buildId,
      createManifest({ assets: [b, a] }).buildId,
    );
  });

  test("build id changes with content hash", () => {
    const a = carAsset();
    const b = carAsset({ sha256: "c".repeat(64) });
    assert.notEqual(
      createManifest({ assets: [a] }).buildId,
      createManifest({ assets: [b] }).buildId,
    );
  });

  test("absolute asset URL is rejected", () => {
    const manifest = createManifest();
    manifest.assets = [carAsset({ url: "/cars/kestrel-240.glb" })];
    expectError(manifest, "url must be a relative");
  });

  test("path traversal is rejected", () => {
    const manifest = createManifest();
    manifest.assets = [carAsset({ url: "cars/../secret.glb" })];
    expectError(manifest, "url must be a relative");
  });

  test("duplicate asset keys are rejected", () => {
    const manifest = createManifest();
    manifest.assets = [carAsset(), carAsset()];
    expectError(manifest, "key is duplicated");
  });

  test("unknown kind is rejected", () => {
    const manifest = createManifest();
    manifest.assets = [carAsset({ kind: "mesh" })];
    expectError(manifest, "kind must be one of");
  });

  test("bad sha256 is rejected", () => {
    const manifest = createManifest();
    manifest.assets = [carAsset({ sha256: "xyz" })];
    expectError(manifest, "sha256 must be 64 lowercase hex");
  });

  test("missing wheel node is rejected", () => {
    const manifest = createManifest();
    manifest.assets = [
      carAsset({
        meta: {
          wheelNodes: {
            frontLeft: "frontLeft",
            frontRight: "frontRight",
            rearLeft: "rearLeft",
          },
        },
      }),
    ];
    expectError(manifest, "wheelNodes.rearRight");
  });

  test("zone with missing asset key is rejected", () => {
    const manifest = createManifest({ assets: [carAsset()] });
    manifest.zones = [
      {
        id: "zone.test",
        kind: "track",
        trackId: "solaria-gp",
        boundsM: [-10, 0, -10, 10, 2, 10],
        assetKeys: ["missing.asset"],
        dependencies: [],
      },
    ];
    expectError(manifest, "references missing asset");
  });

  test("tampered build id is rejected", () => {
    const manifest = createManifest({ assets: [carAsset()] });
    manifest.buildId = `sha256:${"0".repeat(64)}`;
    expectError(manifest, "buildId does not match");
  });

  test("unsafe base URL is rejected", () => {
    const manifest = createManifest();
    manifest.baseUrl = "assets/";
    expectError(manifest, "baseUrl");
  });

  test("car over budget is detected", () => {
    const manifest = createManifest({
      assets: [
        carAsset({
          bytes: 6_000_000,
          meta: { triangles: 100_000, drawCalls: 20 },
        }),
      ],
    });
    const result = checkBudgets(manifest, budgets);
    assert.ok(result.errors.length >= 2, JSON.stringify(result.errors));
  });

  test("valid car is within budget", () => {
    const manifest = createManifest({ assets: [carAsset()] });
    const result = checkBudgets(manifest, budgets);
    assert.deepEqual(result.errors, []);
  });

  log.step(`${passes} passed, ${failures} failed`);
  if (failures > 0) {
    throw new Error(`${failures} self-test(s) failed.`);
  }
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
