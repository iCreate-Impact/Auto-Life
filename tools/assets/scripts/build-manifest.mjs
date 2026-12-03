import process from "node:process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { loadBudgets } from "../lib/budgets.mjs";
import { formatBytes, log } from "../lib/log.mjs";
import {
  buildManifestFromRegistry,
  listUnregisteredFiles,
  loadRegistry,
  readManifest,
  writeManifest,
} from "../lib/manifest.mjs";
import {
  assetsRoot,
  budgetsPath,
  manifestPath,
  registryPath,
  ensureDir,
} from "../lib/paths.mjs";

export async function runBuildManifest({
  check = false,
  registryFile = registryPath,
} = {}) {
  await ensureDir(assetsRoot);
  const registry = await loadRegistry(registryFile);
  const unregistered = await listUnregisteredFiles(registry);
  if (unregistered.length > 0) {
    throw new Error(
      `Unregistered files in apps/web/public/assets:\n${unregistered
        .map((entry) => `  - ${entry}`)
        .join("\n")}\nAdd them to the asset registry or allowUnregistered.`,
    );
  }

  const manifest = await buildManifestFromRegistry(registryFile);
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  const bytes = Buffer.byteLength(serialized, "utf8");
  const budgets = await loadBudgets(budgetsPath);
  if (bytes > budgets.manifest.maxBytes) {
    throw new Error(
      `Manifest is ${formatBytes(bytes)}; limit is ${formatBytes(
        budgets.manifest.maxBytes,
      )}.`,
    );
  }

  if (check) {
    let existing;
    try {
      existing = await readManifest(manifestPath);
    } catch {
      throw new Error("manifest.json is missing; run assets:manifest first.");
    }
    if (JSON.stringify(existing) !== JSON.stringify(manifest)) {
      throw new Error(
        "manifest.json is stale. Run pnpm --filter @auto-life/assets assets:manifest.",
      );
    }
    log.ok(
      `manifest is current: ${formatBytes(bytes)}, build ${manifest.buildId.slice(0, 19)}...`,
    );
    return manifest;
  }

  await writeManifest(manifestPath, manifest);
  log.ok(
    `wrote ${manifest.assets.length} asset entries, ${formatBytes(bytes)}, build ${manifest.buildId.slice(0, 19)}...`,
  );
  return manifest;
}

async function main() {
  const { values } = parseArgs({
    options: {
      check: { type: "boolean", default: false },
      registry: { type: "string" },
    },
  });
  log.step("Building asset manifest");
  try {
    await runBuildManifest({
      check: values.check,
      registryFile: values.registry ?? registryPath,
    });
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (isMainModule(import.meta.url)) {
  await main();
}
