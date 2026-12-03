import process from "node:process";

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

function paint(code, text) {
  return useColor ? `\u001b[${code}m${text}\u001b[0m` : text;
}

export const log = {
  step(message) {
    process.stdout.write(`\n${paint("36", ">")} ${message}\n`);
  },
  info(message) {
    process.stdout.write(`  ${message}\n`);
  },
  ok(message) {
    process.stdout.write(`  ${paint("32", "ok")} ${message}\n`);
  },
  warn(message) {
    process.stdout.write(`  ${paint("33", "warn")} ${message}\n`);
  },
  error(message) {
    process.stderr.write(`  ${paint("31", "error")} ${message}\n`);
  },
};

/** Decimal MB, matching the project's budget wording. */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "n/a";
  }
  if (bytes >= 1_000_000) {
    return `${(bytes / 1_000_000).toFixed(2)} MB`;
  }
  if (bytes >= 1_000) {
    return `${(bytes / 1_000).toFixed(1)} kB`;
  }
  return `${bytes} B`;
}

export function formatCount(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatPercent(part, total) {
  if (total <= 0) {
    return "n/a";
  }
  return `${((part / total) * 100).toFixed(1)}%`;
}
