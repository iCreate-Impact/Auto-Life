import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import * as math from "./trig";

const SOURCE_ROOT = join(process.cwd(), "packages/physics/src");
const WRAPPER_FILE = join(SOURCE_ROOT, "math", "trig.ts");

const WRAPPED_FUNCTIONS = [
  "sin",
  "cos",
  "tan",
  "atan",
  "atan2",
  "exp",
  "log",
  "pow",
  "tanh",
  "cbrt",
  "hypot",
] as const;

const FORBIDDEN_MATH = new RegExp(
  `\\bMath\\.(${WRAPPED_FUNCTIONS.join("|")})\\b`,
  "g",
);

function sourceFiles(): string[] {
  const result: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (entry.isFile() && entry.name.endsWith(".ts")) {
        result.push(path);
      }
    }
  };
  walk(SOURCE_ROOT);
  return result;
}

function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n\r]*/g, "");
}

describe("deterministic math boundary", () => {
  it("wraps every transcendental function used by the physics core", () => {
    for (const name of WRAPPED_FUNCTIONS) {
      expect(typeof math[name], name).toBe("function");
    }
  });

  it("has no direct Math calls in shipped physics source", () => {
    const violations: string[] = [];
    for (const file of sourceFiles()) {
      if (file === WRAPPER_FILE || file.endsWith(".test.ts")) {
        continue;
      }
      const source = withoutComments(readFileSync(file, "utf8"));
      for (const match of source.matchAll(FORBIDDEN_MATH)) {
        violations.push(
          `${relative(SOURCE_ROOT, file).split(sep).join("/")}: ${match[1]}`,
        );
      }
    }
    expect(violations).toEqual([]);
  });

  it("does not read wall-clock time in shipped physics source", () => {
    const violations: string[] = [];
    for (const file of sourceFiles()) {
      if (file === WRAPPER_FILE || file.endsWith(".test.ts")) {
        continue;
      }
      const source = withoutComments(readFileSync(file, "utf8"));
      if (/Date\.now|new Date\(|performance\.now/.test(source)) {
        violations.push(
          relative(SOURCE_ROOT, file).split(sep).join("/"),
        );
      }
    }
    expect(violations).toEqual([]);
  });
});
