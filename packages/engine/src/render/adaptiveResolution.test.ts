import { describe, expect, it } from "vitest";

import {
  ADAPTIVE_SCALE_MAX,
  ADAPTIVE_SCALE_MIN,
  nextAdaptiveScale,
  TARGET_FRAME_MS,
} from "./adaptiveResolution";

describe("adaptive resolution", () => {
  it("keeps the scale inside the deadband", () => {
    expect(nextAdaptiveScale(0.9, TARGET_FRAME_MS * 1.1)).toBe(0.9);
    expect(nextAdaptiveScale(0.9, TARGET_FRAME_MS * 1.05)).toBe(0.9);
  });

  it("recovers when vsync pins the frame time to target", () => {
    expect(nextAdaptiveScale(0.9, TARGET_FRAME_MS)).toBeCloseTo(0.95, 12);
  });

  it("lowers resolution when frames are consistently slow", () => {
    expect(nextAdaptiveScale(1, TARGET_FRAME_MS * 1.5)).toBeCloseTo(
      0.95,
      12,
    );
  });

  it("raises resolution when frames are comfortably fast", () => {
    expect(nextAdaptiveScale(0.7, TARGET_FRAME_MS * 0.5)).toBeCloseTo(
      0.75,
      12,
    );
  });

  it("clamps to the configured range", () => {
    expect(nextAdaptiveScale(ADAPTIVE_SCALE_MIN, 40)).toBe(
      ADAPTIVE_SCALE_MIN,
    );
    expect(nextAdaptiveScale(ADAPTIVE_SCALE_MAX, 8)).toBe(
      ADAPTIVE_SCALE_MAX,
    );
  });

  it("ignores invalid frame times", () => {
    expect(nextAdaptiveScale(0.8, 0)).toBe(0.8);
    expect(nextAdaptiveScale(0.8, Number.NaN)).toBe(0.8);
  });
});
