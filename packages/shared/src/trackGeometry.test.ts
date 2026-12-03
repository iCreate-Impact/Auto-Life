import { describe, expect, it } from "vitest";

import { sampleTrackSpline } from "./trackGeometry";
import type { TrackSplineDefinition } from "./trackDefinition";

function lineSpline(): TrackSplineDefinition {
  return {
    interpolation: "centripetal-catmull-rom",
    sampleSpacingM: 10,
    points: [
      { positionM: [0, 0, 0], widthM: 10, bankingRad: 0 },
      { positionM: [0, 0, 50], widthM: 8, bankingRad: 0.02 },
      { positionM: [0, 0, 100], widthM: 12, bankingRad: 0 },
    ],
  };
}

function loopSpline(): TrackSplineDefinition {
  return {
    interpolation: "centripetal-catmull-rom",
    sampleSpacingM: 5,
    points: [
      { positionM: [0, 0, 0], widthM: 10, bankingRad: 0 },
      { positionM: [100, 0, 0], widthM: 10, bankingRad: 0 },
      { positionM: [100, 0, 60], widthM: 10, bankingRad: 0 },
      { positionM: [0, 0, 60], widthM: 10, bankingRad: 0 },
    ],
  };
}

describe("track spline sampling", () => {
  it("samples an open line at a deterministic spacing", () => {
    const first = sampleTrackSpline(lineSpline(), false);
    const second = sampleTrackSpline(lineSpline(), false);

    expect(first.lengthM).toBeGreaterThan(99);
    expect(first.lengthM).toBeLessThan(101);
    expect(first.samples).toHaveLength(11);
    expect(first.samples[0].sM).toBe(0);
    expect(first.samples.at(-1)?.sM).toBe(first.lengthM);
    expect(first.samples.at(-1)?.positionM[2]).toBeCloseTo(100, 4);
    expect(first.samples[0].widthM).toBe(10);
    expect(first.samples.at(-1)?.widthM).toBe(12);
    expect(first.samples).toEqual(second.samples);
  });

  it("closes a loop and returns to the first point", () => {
    const result = sampleTrackSpline(loopSpline(), true);
    expect(result.lengthM).toBeGreaterThan(300);
    const first = result.samples[0];
    const last = result.samples.at(-1);
    expect(last).toBeDefined();
    if (!last) {
      return;
    }
    expect(last.positionM[0]).toBeCloseTo(first.positionM[0], 4);
    expect(last.positionM[1]).toBeCloseTo(first.positionM[1], 4);
    expect(last.positionM[2]).toBeCloseTo(first.positionM[2], 4);
    for (const sample of result.samples) {
      expect(Number.isFinite(sample.widthM)).toBe(true);
      expect(Number.isFinite(sample.bankingRad)).toBe(true);
      expect(Math.hypot(...sample.tangentM)).toBeCloseTo(1, 4);
    }
  });

  it("does not use random or time-dependent output", () => {
    const a = sampleTrackSpline(loopSpline(), true);
    const b = sampleTrackSpline(loopSpline(), true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
