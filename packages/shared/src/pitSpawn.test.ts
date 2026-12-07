import { describe, expect, it } from "vitest";

import { createPitBoxSpawn } from "./pitSpawn";
import { isPointInPitLane } from "./raceSession";
import { SOLARIA_GP } from "./tracks/solariaGp";
import { TrackProjector } from "./trackProjection";

describe("pit box spawn", () => {
  it("places the middle box on the pit lane and points down the lane", () => {
    const boxes = SOLARIA_GP.pitLane?.boxes ?? [];
    const middle = boxes[Math.floor(boxes.length / 2)];
    expect(middle).toBeDefined();

    const spawn = createPitBoxSpawn(SOLARIA_GP);
    const projection = new TrackProjector(SOLARIA_GP).project(
      spawn.positionM,
    );

    expect(Math.abs(projection.sM - (middle?.sM ?? 0))).toBeLessThan(2.5);
    expect(
      isPointInPitLane(
        SOLARIA_GP.pitLane!,
        projection.sM,
        projection.lateralM,
      ),
    ).toBe(true);
    expect(Math.abs(projection.lateralM - (middle?.offsetM ?? 0))).toBeLessThan(
      0.05,
    );

    const expectedYaw = Math.atan2(
      projection.tangentM[0],
      projection.tangentM[2],
    );
    expect(Math.cos(spawn.yawRad)).toBeCloseTo(Math.cos(expectedYaw), 3);
    expect(Math.sin(spawn.yawRad)).toBeCloseTo(Math.sin(expectedYaw), 3);
    expect(spawn.positionM[1]).toBeGreaterThan(0);
  });
});
