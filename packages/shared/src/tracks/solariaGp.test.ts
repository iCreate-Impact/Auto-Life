import { describe, expect, it } from "vitest";

import { buildTrackMesh } from "../trackMesh";
import { sampleTrackSpline } from "../trackGeometry";
import {
  SOLARIA_GP,
  SOLARIA_GP_CORNER_COUNT,
  SOLARIA_GP_LENGTH_M,
} from "./solariaGp";

describe("Solaria GP", () => {
  it("is a 4–5 km closed circuit with three sectors and a pit lane", () => {
    const sampling = sampleTrackSpline(SOLARIA_GP.spline, SOLARIA_GP.closed);
    expect(sampling.lengthM).toBeCloseTo(SOLARIA_GP_LENGTH_M, 6);
    expect(sampling.lengthM).toBeGreaterThan(4_000);
    expect(sampling.lengthM).toBeLessThan(5_000);
    expect(sampling.samples[0]?.positionM).toEqual([0, 0, 0]);
    expect(sampling.samples.at(-1)?.positionM).toEqual([0, 0, 0]);
    expect(SOLARIA_GP.sectors).toHaveLength(3);
    expect(SOLARIA_GP.pitLane?.boxes.length).toBeGreaterThan(0);
    const pitLane = SOLARIA_GP.pitLane;
    expect(pitLane?.side).toBe("right");
    for (const box of pitLane?.boxes ?? []) {
      expect(box.offsetM).toBe(-(pitLane?.offsetM ?? 0));
    }
    expect(SOLARIA_GP.surfaces.some((zone) => zone.surface === "wetAsphalt")).toBe(
      true,
    );
    expect(SOLARIA_GP_CORNER_COUNT).toBe(14);
  });

  it("has a meaningful elevation range and banking", () => {
    const sampling = sampleTrackSpline(SOLARIA_GP.spline, SOLARIA_GP.closed);
    const elevations = sampling.samples.map((sample) => sample.positionM[1]);
    const minY = Math.min(...elevations);
    const maxY = Math.max(...elevations);
    expect(maxY - minY).toBeGreaterThan(15);
    expect(
      sampling.samples.some((sample) => sample.bankingRad > 0.05),
    ).toBe(true);
    expect(
      sampling.samples.some((sample) => sample.bankingRad < -0.05),
    ).toBe(true);
  });

  it("splits road colliders by surface zone", () => {
    const mesh = buildTrackMesh(SOLARIA_GP);
    expect(mesh.road.map((section) => section.surface)).toEqual([
      "asphalt",
      "wetAsphalt",
      "asphalt",
    ]);
    for (const section of mesh.road) {
      expect(section.mesh.positions.length).toBeGreaterThan(0);
      expect(section.mesh.indices.length).toBeGreaterThan(0);
    }
  });

  it("follows the hillside with runoff instead of dropping to the slab", () => {
    const mesh = buildTrackMesh(SOLARIA_GP);
    expect(mesh.runoff.length).toBe(SOLARIA_GP.surfaces.length * 4);
    const highest = mesh.samples.reduce((best, sample) =>
      sample.positionM[1] > best.positionM[1] ? sample : best,
    );
    const elevated = mesh.runoff.filter(
      (section) =>
        section.sStartM <= highest.sM && section.sEndM >= highest.sM,
    );
    expect(elevated.length).toBe(4);
    for (const section of elevated) {
      const maxY = Math.max(
        ...Array.from(section.mesh.positions)
          .filter((_, index) => index % 3 === 1),
      );
      expect(maxY).toBeGreaterThan(highest.positionM[1] - 1);
    }
  });
});
