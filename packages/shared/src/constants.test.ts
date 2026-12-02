import { describe, expect, it } from "vitest";

import {
  DEFAULT_QUALITY_TIER,
  QUALITY_TIERS,
  SIM_DT_SECONDS,
  SIM_TICK_HZ,
  STORE_UPDATE_HZ,
} from "./constants";

describe("shared simulation constants", () => {
  it("keeps 120 Hz as the canonical tick rate", () => {
    expect(SIM_TICK_HZ).toBe(120);
    expect(SIM_DT_SECONDS * SIM_TICK_HZ).toBeCloseTo(1, 12);
  });

  it("keeps the React bridge between 10 and 30 Hz", () => {
    expect(STORE_UPDATE_HZ).toBeGreaterThanOrEqual(10);
    expect(STORE_UPDATE_HZ).toBeLessThanOrEqual(30);
  });

  it("ships a valid default quality tier", () => {
    expect(QUALITY_TIERS).toContain(DEFAULT_QUALITY_TIER);
  });
});
