import { describe, expect, it } from "vitest";

import * as math from "./trig";

// Vitest provides Vite's raw-module glob at runtime. Declare only the shape we
// use so the physics package still typechecks without pulling in browser types.
declare global {
  interface ImportMeta {
    glob(
      pattern: string,
      options: { query: string; import: string; eager: true },
    ): Record<string, string>;
  }
}

const SOURCE_MODULES = import.meta.glob("../**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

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

function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n\r]*/g, "");
}

function sourceEntries(): [string, string][] {
  return Object.entries(SOURCE_MODULES).filter(
    ([path]) =>
      !path.endsWith(".test.ts") && path !== "./trig.ts",
  );
}

describe("deterministic math boundary", () => {
  it("wraps every transcendental function used by the physics core", () => {
    for (const name of WRAPPED_FUNCTIONS) {
      expect(typeof math[name], name).toBe("function");
    }
  });

  it("has no direct Math calls in shipped physics source", () => {
    const violations: string[] = [];
    for (const [path, source] of sourceEntries()) {
      for (const match of withoutComments(source).matchAll(FORBIDDEN_MATH)) {
        violations.push(`${path}: ${match[1]}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("does not read wall-clock time in shipped physics source", () => {
    const violations: string[] = [];
    for (const [path, source] of sourceEntries()) {
      if (/Date\.now|new Date\(|performance\.now/.test(withoutComments(source))) {
        violations.push(path);
      }
    }
    expect(violations).toEqual([]);
  });
});
