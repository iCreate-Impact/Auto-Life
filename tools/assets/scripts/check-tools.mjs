import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

import { isMainModule } from "../lib/cli.mjs";
import { log } from "../lib/log.mjs";

function run(command, args = []) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    windowsHide: true,
    shell: process.platform === "win32" && !path.isAbsolute(command),
  });
  return {
    ok: result.status === 0,
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    error: result.error?.message ?? null,
  };
}

function firstLine(text) {
  return text.split(/\r?\n/)[0]?.trim() ?? "";
}

function versionTuple(text) {
  const match = text.match(/(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

function atLeast(actual, required) {
  if (!actual) {
    return false;
  }
  for (let index = 0; index < required.length; index += 1) {
    if (actual[index] > required[index]) {
      return true;
    }
    if (actual[index] < required[index]) {
      return false;
    }
  }
  return true;
}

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

function checkTool(label, command, args, { required } = {}) {
  const result = run(command, args);
  if (!result.ok) {
    log.warn(`${label}: not found${command !== label ? ` (${command})` : ""}`);
    return { label, ok: false, required };
  }
  log.ok(`${label}: ${firstLine(result.output) || "available"}`);
  return { label, ok: true, required, output: result.output };
}

async function main() {
  const { values } = parseArgs({
    options: { strict: { type: "boolean", default: false } },
  });
  const checks = [];
  log.step("Toolchain check");

  const nodeVersion = process.versions.node;
  const nodeOk = atLeast(versionTuple(nodeVersion), [22, 0, 0]);
  if (nodeOk) {
    log.ok(`Node: ${nodeVersion}`);
  } else {
    log.error(`Node: ${nodeVersion} (need >= 22)`);
  }
  checks.push({ label: "Node", ok: nodeOk, required: true });

  const pnpm = run("pnpm", ["--version"]);
  const pnpmVersion = pnpm.ok ? firstLine(pnpm.output) : "";
  const pnpmOk = atLeast(versionTuple(pnpmVersion), [9, 0, 0]);
  if (pnpmOk) {
    log.ok(`pnpm: ${pnpmVersion}`);
  } else {
    log.warn(`pnpm: ${pnpmVersion || "not found"} (need >= 9)`);
  }
  checks.push({ label: "pnpm", ok: pnpmOk, required: true });

  checks.push(checkTool("git", "git", ["--version"], { required: false }));
  checks.push(
    checkTool("ffmpeg", "ffmpeg", ["-version"], { required: false }),
  );
  checks.push(
    checkTool("ffprobe", "ffprobe", ["-version"], { required: false }),
  );

  const blender = findBlender();
  if (blender === "blender") {
    checks.push(
      checkTool("Blender", "blender", ["--version"], { required: false }),
    );
  } else {
    const result = run(blender, ["--version"]);
    if (result.ok) {
      log.ok(`Blender: ${firstLine(result.output)} (${blender})`);
      checks.push({ label: "Blender", ok: true, required: false });
    } else {
      log.warn(`Blender: not found at ${blender}`);
      checks.push({ label: "Blender", ok: false, required: false });
    }
  }

  const ktx = process.env.KTX_CLI || "ktx";
  const ktxResult = run(ktx, ["--version"]);
  if (ktxResult.ok) {
    log.ok(`KTX-Software: ${firstLine(ktxResult.output)}`);
    checks.push({ label: "KTX-Software", ok: true, required: false });
  } else {
    log.warn("KTX-Software: not found (optional; needed for ktx validate)");
    checks.push({ label: "KTX-Software", ok: false, required: false });
  }

  const failed = checks.filter((check) => check.required && !check.ok);
  const optionalFailed = checks.filter(
    (check) => !check.required && !check.ok,
  );
  if (failed.length > 0) {
    throw new Error(
      `Missing required tool(s): ${failed.map((check) => check.label).join(", ")}.`,
    );
  }
  if (values.strict && optionalFailed.length > 0) {
    throw new Error(
      `Missing optional tool(s) in --strict mode: ${optionalFailed
        .map((check) => check.label)
        .join(", ")}.`,
    );
  }
  log.ok("C1 pipeline prerequisites are available");
}

if (isMainModule(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
