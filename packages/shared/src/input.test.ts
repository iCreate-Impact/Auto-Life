import { describe, expect, it } from "vitest";

import {
  NEUTRAL_INPUT,
  quantizeAxis,
  sanitizeInputFrame,
} from "./input";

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

  it("quantizes effective steer, throttle and brake idempotently", () => {
    const first = sanitizeInputFrame(
      { steer: 0.123456, throttle: 0.654321, brake: 0.333333 },
      3,
    );
    const second = sanitizeInputFrame(first, 3);
    expect(first.steer).toBe(quantizeAxis(0.123456, -1, 1));
    expect(first.throttle).toBe(quantizeAxis(0.654321, 0, 1));
    expect(first.brake).toBe(quantizeAxis(0.333333, 0, 1));
    expect(second.steer).toBe(first.steer);
    expect(second.throttle).toBe(first.throttle);
    expect(second.brake).toBe(first.brake);
  });
});
