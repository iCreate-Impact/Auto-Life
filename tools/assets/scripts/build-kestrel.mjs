import { existsSync, readdirSync } from "node:fs";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";

import { isMainModule } from "../lib/cli.mjs";
import { validateGlbAsset } from "../lib/glb-asset-validation.mjs";
import { inspectGlb, optimizeGlb } from "../lib/gltf.mjs";
import { createKestrelTextures } from "../lib/kestrel-textures.mjs";
import { formatBytes, formatCount, log } from "../lib/log.mjs";
import { writeJson } from "../lib/manifest.mjs";
import {
  assetsRoot,
  carsConfigPath,
  registryPath,
  repoRoot,
  workRoot,
} from "../lib/paths.mjs";

const CAR_ID = "kestrel-240";
const TEXTURE_SIZE = 512;
const WHEEL_IDS = ["frontLeft", "frontRight", "rearLeft", "rearRight"];

function findBlender() {
  if (process.env.BLENDER_BIN) {
    return process.env.BLENDER_BIN;
  }
  const candidates = [];
  if (process.platform === "win32") {
    const root = path.join(
      process.env.ProgramFiles ?? "C:\\Program Files",
      "Blender Foundation",
    );
    if (existsSync(root)) {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          candidates.push(path.join(root, entry.name, "blender.exe"));
        }
      }
    }
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/Blender.app/Contents/MacOS/Blender");
  } else {
    candidates.push("/usr/bin/blender", "/usr/local/bin/blender");
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return "blender";
}

function runBlender(blender, configPath, outDir) {
  const scriptPath = path.join(
    repoRoot,
    "tools",
    "assets",
    "blender",
    "build-kestrel.py",
  );
  const result = spawnSync(
    blender,
    [
      "--background",
      "--factory-startup",
      "--python",
      scriptPath,
      "--python-exit-code",
      "2",
      "--",
      "--config",
      configPath,
      "--out-dir",
      outDir,
    ],
    {
      encoding: "utf8",
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  if (result.error) {
    throw new Error(`Could not start Blender: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const missing = [0, 1, 2].filter(
      (lod) => !existsSync(path.join(outDir, `kestrel-240.lod${lod}.source.glb`)),
    );
    if (missing.length > 0) {
      throw new Error(
        `Blender exited ${result.status} and did not write LOD ${missing.join(
          ", ",
        )}.\n${output}`,
      );
    }
    log.warn(
      `Blender exited ${result.status} after writing every source GLB; continuing.`,
    );
  }
  return output;
}

function round(value, digits = 4) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function roundBounds(bounds) {
  return {
    min: bounds.min.map((value) => round(value)),
    max: bounds.max.map((value) => round(value)),
  };
}

function expectedWheelTranslation(car, wheel) {
  return [
    wheel.hardpointM[0],
    wheel.hardpointM[1] - car.suspensionRestLengthM,
    wheel.hardpointM[2],
  ];
}

function checkWheelNodes(car, info, key) {
  const byName = new Map();
  for (const node of info.nodes) {
    if (!node.name) {
      continue;
    }
    if (byName.has(node.name)) {
      throw new Error(`${key}: duplicate GLB node "${node.name}".`);
    }
    byName.set(node.name, node);
  }
  for (const wheel of car.wheels) {
    const node = byName.get(wheel.id);
    if (!node) {
      throw new Error(`${key}: missing wheel node "${wheel.id}".`);
    }
    const expected = expectedWheelTranslation(car, wheel);
    const actual = node.translation;
    if (
      !Array.isArray(actual) ||
      actual.length !== 3 ||
      actual.some(
        (value, index) => Math.abs(value - expected[index]) > 0.002,
      )
    ) {
      throw new Error(
        `${key}: wheel node "${wheel.id}" is at ${JSON.stringify(
          actual,
        )}; expected ${JSON.stringify(expected)}.`,
      );
    }
  }
}

function checkBudget(car, lod, triangles, drawCalls) {
  const target = car.visual.lodTriangles[lod];
  if (Number.isInteger(target) && triangles > target) {
    log.warn(
      `LOD${lod}: ${formatCount(triangles)} triangles exceeds the ` +
        `${formatCount(target)} target.`,
    );
  }
  if (drawCalls > 12) {
    throw new Error(`LOD${lod}: ${drawCalls} draw calls exceeds the 12 cap.`);
  }
}

function unionBounds(boundsList) {
  return {
    min: [0, 1, 2].map((axis) =>
      Math.min(...boundsList.map((bounds) => bounds.min[axis])),
    ),
    max: [0, 1, 2].map((axis) =>
      Math.max(...boundsList.map((bounds) => bounds.max[axis])),
    ),
  };
}

async function main() {
  log.step("Building Kestrel 240");
  const cars = JSON.parse(await readFile(carsConfigPath, "utf8"));
  const car = cars.cars?.find((entry) => entry.id === CAR_ID);
  if (!car) {
    throw new Error(`cars.json does not contain ${CAR_ID}.`);
  }
  if (!Array.isArray(car.wheels) || car.wheels.length !== WHEEL_IDS.length) {
    throw new Error(`${CAR_ID}: expected four wheels in cars.json.`);
  }
  const wheelIds = new Set(car.wheels.map((wheel) => wheel.id));
  for (const wheelId of WHEEL_IDS) {
    if (!wheelIds.has(wheelId)) {
      throw new Error(`${CAR_ID}: missing wheel ${wheelId}.`);
    }
  }

  const blender = findBlender();
  log.info(`Blender: ${blender}`);

  const buildDir = path.join(workRoot, CAR_ID);
  const textureDir = path.join(buildDir, "textures");
  await rm(buildDir, { recursive: true, force: true });
  await mkdir(buildDir, { recursive: true });
  await mkdir(textureDir, { recursive: true });

  log.step("Generating deterministic paint and livery textures");
  const textures = await createKestrelTextures(textureDir);
  log.ok(`paint: ${formatBytes((await stat(textures.paint)).size)}`);
  log.ok(`livery: ${formatBytes((await stat(textures.livery)).size)}`);

  const configPath = path.join(buildDir, "build-config.json");
  await writeJson(configPath, {
    car: {
      id: car.id,
      name: car.name,
      suspensionRestLengthM: car.suspensionRestLengthM,
      wheels: car.wheels,
      visual: car.visual,
    },
    textures,
  });

  log.step("Exporting source LODs with Blender");
  const blenderOutput = runBlender(blender, configPath, buildDir);
  for (const line of blenderOutput.split(/\r?\n/)) {
    if (line.includes("KESTREL_EXPORTED")) {
      log.ok(line.replace("KESTREL_EXPORTED ", ""));
    }
  }

  const outputDir = path.join(assetsRoot, "cars", CAR_ID);
  await mkdir(outputDir, { recursive: true });

  const assetEntries = [];
  const lodBounds = [];
  for (const lod of [0, 1, 2]) {
    const sourcePath = path.join(
      buildDir,
      `kestrel-240.lod${lod}.source.glb`,
    );
    if (!existsSync(sourcePath)) {
      throw new Error(`Blender did not write ${sourcePath}.`);
    }
    const outputPath = path.join(
      outputDir,
      `kestrel-240.lod${lod}.glb`,
    );

    log.step(`Optimizing LOD${lod} to meshopt + KTX2`);
    await optimizeGlb({
      inputPath: sourcePath,
      outputPath,
      maxTextureSize: TEXTURE_SIZE,
    });

    const info = await inspectGlb(outputPath);
    if (!info.boundsM) {
      throw new Error(`LOD${lod}: GLB has no bounds.`);
    }
    if (info.textures.length === 0) {
      throw new Error(`LOD${lod}: GLB has no textures.`);
    }
    checkWheelNodes(car, info, `LOD${lod}`);
    checkBudget(car, lod, info.triangles, info.drawCalls);

    const key = `kestrel-240-lod${lod}`;
    const meta = {
      lod,
      group: `car.${CAR_ID}`,
      triangles: info.triangles,
      drawCalls: info.drawCalls,
      boundsM: roundBounds(info.boundsM),
      paintMaterial: car.visual.paintMaterialName,
      liveryMaterial: car.visual.liveryMaterialName,
      wheelNodes: Object.fromEntries(
        WHEEL_IDS.map((wheelId) => [wheelId, wheelId]),
      ),
    };
    const entry = {
      key,
      kind: "model",
      path: `cars/${CAR_ID}/kestrel-240.lod${lod}.glb`,
      mimeType: "model/gltf-binary",
      meta,
    };
    const validation = await validateGlbAsset(
      { key, meta },
      outputPath,
      { car: true },
    );
    for (const warning of validation.warnings) {
      log.warn(warning);
    }
    if (validation.errors.length > 0) {
      throw new Error(
        `LOD${lod} failed asset validation:\n${validation.errors
          .map((error) => `  - ${error}`)
          .join("\n")}`,
      );
    }

    const size = (await stat(outputPath)).size;
    log.ok(
      `LOD${lod}: ${formatCount(info.triangles)} tris, ` +
        `${info.drawCalls} draw calls, ${formatBytes(size)}`,
    );
    log.ok(
      `bounds ${JSON.stringify(meta.boundsM.min)} .. ` +
        `${JSON.stringify(meta.boundsM.max)}`,
    );
    assetEntries.push(entry);
    lodBounds.push(meta.boundsM);
  }

  const registry = JSON.parse(await readFile(registryPath, "utf8"));
  const zone = {
    id: CAR_ID,
    kind: "car",
    assetKeys: assetEntries.map((entry) => entry.key),
    boundsM: roundBounds(unionBounds(lodBounds)),
  };
  registry.assets = [
    ...(registry.assets ?? []).filter(
      (entry) => !entry.key.startsWith(`${CAR_ID}-lod`),
    ),
    ...assetEntries,
  ];
  registry.zones = [
    ...(registry.zones ?? []).filter((entry) => entry.id !== CAR_ID),
    zone,
  ];
  await writeJson(registryPath, registry);

  log.step("Kestrel registry updated");
  log.info(`asset keys: ${assetEntries.map((entry) => entry.key).join(", ")}`);
  log.info(`zone: ${zone.id} (${zone.kind})`);
  log.info("Next: pnpm --filter @auto-life/assets assets:manifest");
  log.info("Then: pnpm --filter @auto-life/assets assets:validate");
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
