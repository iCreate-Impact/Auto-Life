import { describe, expect, it } from "vitest";

import { NEUTRAL_INPUT, sanitizeInputFrame } from "./input";

describe("input frame", () => {
  it("defaults to the automatic gearbox", () => {
    expect(NEUTRAL_INPUT.gearboxMode).toBe("auto");
    expect(sanitizeInputFrame({}, 1).gearboxMode).toBe("auto");
  });

  it("preserves manual gearbox requests", () => {
    expect(
      sanitizeInputFrame({ gearboxMode: "manual" }, 2).gearboxMode,
    ).toBe("manual");
  });
});
