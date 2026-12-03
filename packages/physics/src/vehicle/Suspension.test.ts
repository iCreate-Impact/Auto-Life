import { describe, expect, it } from "vitest";

import {
  compressionFromRayDistance,
  suspensionForceFromDefinition,
  suspensionForceN,
} from "./Suspension";

const SUSPENSION = {
  springRateNPerM: 40_000,
  bumpStopTravelM: 0.12,
  bumpStopRateNPerM: 200_000,
  damperCompressionNsPerM: 3_000,
  damperReboundNsPerM: 4_000,
};

describe("raycast suspension", () => {
  it("turns ray distance into bounded compression", () => {
    expect(
      compressionFromRayDistance(0.3, 0.32, 0.54, 0.2),
    ).toBeCloseTo(0.08, 6);
    expect(compressionFromRayDistance(0.3, 0.32, 0.1, 0.2)).toBe(0.2);
    expect(compressionFromRayDistance(0.3, 0.32, 2, 0.2)).toBe(0);
  });

  it("adds bump-stop force only after its travel", () => {
    const before = suspensionForceN({
      compressionM: 0.11,
      compressionVelocityMs: 0,
      ...SUSPENSION,
    });
    const after = suspensionForceN({
      compressionM: 0.14,
      compressionVelocityMs: 0,
      ...SUSPENSION,
    });
    expect(before).toBeCloseTo(0.11 * SUSPENSION.springRateNPerM, 6);
    expect(after).toBeCloseTo(
      0.14 * SUSPENSION.springRateNPerM +
        0.02 * SUSPENSION.bumpStopRateNPerM,
      6,
    );
  });

  it("uses separate compression and rebound damping and never pulls", () => {
    const compression = suspensionForceFromDefinition(
      {
        restLengthM: 0.3,
        maxCompressionM: 0.2,
        ...SUSPENSION,
      },
      0.08,
      1,
    );
    const rebound = suspensionForceFromDefinition(
      {
        restLengthM: 0.3,
        maxCompressionM: 0.2,
        ...SUSPENSION,
      },
      0.08,
      -1,
    );

    expect(compression).toBeGreaterThan(0.08 * SUSPENSION.springRateNPerM);
    expect(rebound).toBeLessThan(0.08 * SUSPENSION.springRateNPerM);
    expect(rebound).toBeGreaterThanOrEqual(0);
  });
});
