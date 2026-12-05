import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const physicsRestrictions = {
  "no-restricted-properties": [
    "error",
    {
      object: "Math",
      property: "random",
      message: "The physics core is deterministic: use the seeded PRNG.",
    },
    {
      object: "Math",
      property: "sin",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "cos",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "tan",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "atan",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "atan2",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "exp",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "log",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "pow",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "tanh",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "cbrt",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
    {
      object: "Math",
      property: "hypot",
      message: "Use the wrappers in packages/physics/src/math/trig.ts.",
    },
  ],
  "no-restricted-syntax": [
    "error",
    {
      selector:
        "CallExpression[callee.object.name='Date'][callee.property.name='now']",
      message: "The physics core must not read wall-clock time.",
    },
    {
      selector: "NewExpression[callee.name='Date']",
      message: "The physics core must not read wall-clock time.",
    },
    {
      selector:
        "CallExpression[callee.object.name='performance'][callee.property.name='now']",
      message: "The physics core must not read wall-clock time.",
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: {
        rootDir: "apps/web/",
      },
    },
  },
  {
    files: ["packages/physics/**/*.ts"],
    rules: physicsRestrictions,
  },
  {
    files: ["packages/physics/src/math/trig.ts"],
    rules: {
      "no-restricted-properties": "off",
      "no-restricted-syntax": "off",
    },
  },
  {
    // Tests may use Math helpers for assertions; the source guard below only
    // covers shipped physics code.
    files: ["packages/physics/**/*.test.ts"],
    rules: {
      "no-restricted-properties": "off",
    },
  },
  globalIgnores([
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/dist/**",
    "**/coverage/**",
    "**/node_modules/**",
    "**/.turbo/**",
    "apps/web/public/basis/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
