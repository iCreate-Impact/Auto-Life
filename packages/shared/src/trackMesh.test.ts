import { describe, expect, it } from "vitest";

import { buildTrackMesh } from "./trackMesh";
import { PLACEHOLDER_TRACK } from "./tracks/placeholderTrack";

describe("buildTrackMesh", () => {
  it("builds finite road, kerb and wall triangles from the sampled centreline", () => {
    const mesh = buildTrackMesh(PLACEHOLDER_TRACK);
    const road = mesh.road[0];
    expect(road?.surface).toBe("asphalt");
    expect(road?.mesh.positions.length).toBe(mesh.samples.length * 6);
    expect(road?.mesh.indices.length).toBe(
      (mesh.samples.length - 1) * 6,
    );
    expect(road?.mesh.uvs.length).toBe(mesh.samples.length * 4);
    expect(mesh.kerbs[0]?.mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.walls[0]?.mesh.indices.length).toBeGreaterThan(0);

    for (const section of [
      ...mesh.road,
      ...mesh.runoff,
      ...mesh.kerbs,
      ...mesh.walls,
    ]) {
      const vertexCount = section.mesh.positions.length / 3;
      expect(vertexCount).toBeGreaterThan(0);
      expect(section.mesh.indices.length % 3).toBe(0);
      for (const index of section.mesh.indices) {
        expect(index).toBeLessThan(vertexCount);
      }
      for (const value of section.mesh.positions) {
        expect(Number.isFinite(value)).toBe(true);
      }
      for (const value of section.mesh.uvs) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it("keeps the banked road edges at the sampled width", () => {
    const mesh = buildTrackMesh(PLACEHOLDER_TRACK);
    const road = mesh.road[0];
    if (!road) {
      throw new Error("missing road");
    }
    const sampleIndex = mesh.samples.findIndex(
      (sample) => sample.bankingRad > 0.15,
    );
    expect(sampleIndex).toBeGreaterThan(0);
    const left = readVec3(road.mesh.positions, sampleIndex * 2);
    const right = readVec3(road.mesh.positions, sampleIndex * 2 + 1);
    const sample = mesh.samples[sampleIndex];
    expect(left[1]).toBeGreaterThan(right[1]);
    expect(
      Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]),
    ).toBeCloseTo(sample.widthM, 2);
  });

  it("builds a gravel shoulder and grass runoff on both sides", () => {
    const mesh = buildTrackMesh(PLACEHOLDER_TRACK);
    expect(mesh.runoff.map((section) => `${section.side}:${section.surface}`)).toEqual([
      "left:gravel",
      "left:grass",
      "right:gravel",
      "right:grass",
    ]);

    const road = mesh.road[0];
    if (!road) {
      throw new Error("missing road");
    }
    const sampleIndex = 12;
    const leftRoad = readVec3(road.mesh.positions, sampleIndex * 2);
    const rightRoad = readVec3(road.mesh.positions, sampleIndex * 2 + 1);
    const leftShoulder = mesh.runoff.find(
      (section) => section.side === "left" && section.surface === "gravel",
    );
    const rightShoulder = mesh.runoff.find(
      (section) => section.side === "right" && section.surface === "gravel",
    );
    if (!leftShoulder || !rightShoulder) {
      throw new Error("missing runoff");
    }
    const leftInner = readVec3(leftShoulder.mesh.positions, sampleIndex * 2);
    const rightInner = readVec3(rightShoulder.mesh.positions, sampleIndex * 2);
    expect(leftInner[1]).toBeCloseTo(leftRoad[1] - 0.02, 5);
    expect(rightInner[1]).toBeCloseTo(rightRoad[1] - 0.02, 5);
  });
});

function readVec3(values: Float32Array, index: number): [number, number, number] {
  return [
    values[index * 3] ?? 0,
    values[index * 3 + 1] ?? 0,
    values[index * 3 + 2] ?? 0,
  ];
}
