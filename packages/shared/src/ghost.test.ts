import { describe, expect, it } from "vitest";

import {
  createGhostPoseTrack,
  ghostPoseTrackBytes,
  GHOST_POSE_SAMPLE_HZ,
} from "./ghost";

describe("ghost pose track", () => {
  it("preallocates a fixed-rate pose track", () => {
    const track = createGhostPoseTrack(600);
    expect(track.sampleHz).toBe(GHOST_POSE_SAMPLE_HZ);
    expect(track.capacity).toBe(600);
    expect(track.columns.positionX).toHaveLength(600);
    expect(track.columns.quaternionW).toHaveLength(600);
    expect(track.columns.gear).toBeInstanceOf(Uint8Array);
    expect(ghostPoseTrackBytes(track)).toBeGreaterThan(600 * 4);
  });

  it("rejects an invalid capacity", () => {
    expect(() => createGhostPoseTrack(0)).toThrow(/capacity/);
  });
});
