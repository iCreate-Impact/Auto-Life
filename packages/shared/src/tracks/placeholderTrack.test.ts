import { describe, expect, it } from "vitest";

import { sampleTrackSpline } from "../trackGeometry";
import { PLACEHOLDER_TRACK } from "./placeholderTrack";

describe("placeholder track", () => {
  it("is a valid closed circuit with a usable start line", () => {
    const sampling = sampleTrackSpline(
      PLACEHOLDER_TRACK.spline,
      PLACEHOLDER_TRACK.closed,
    );
    expect(sampling.lengthM).toBeGreaterThan(500);
    expect(sampling.samples.length).toBeGreaterThan(200);
    expect(sampling.samples[0]?.positionM).toEqual([0, 0, 0]);
    expect(sampling.samples.at(-1)?.positionM).toEqual([0, 0, 0]);
    expect(PLACEHOLDER_TRACK.gates[0]?.sM).toBe(0);
    expect(PLACEHOLDER_TRACK.surfaces.some((zone) => zone.surface === "asphalt")).toBe(
      true,
    );
  });
});
