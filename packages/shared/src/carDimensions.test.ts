import { describe, expect, it } from "vitest";

import { CAR_DIMENSIONS, carDimensionsById } from "./carDimensions";
import { PROTOTYPE_CAR_DEFINITION } from "./carDefinition";

describe("car dimensions handoff", () => {
  it("keeps Kestrel in sync with the existing car JSON", () => {
    const dimensions = carDimensionsById("kestrel-240");
    expect(dimensions.status).toBe("existing");
    for (const wheel of PROTOTYPE_CAR_DEFINITION.wheels) {
      expect(dimensions.hardpointsM[wheel.id]).toEqual(wheel.hardpointM);
      expect(dimensions.wheelRadiusM).toBe(wheel.radiusM);
      expect(dimensions.wheelWidthM).toBe(wheel.widthM);
    }
  });

  it("publishes consistent wheelbase and track widths", () => {
    for (const dimensions of CAR_DIMENSIONS) {
      expect(dimensions.wheelIds).toEqual([
        "frontLeft",
        "frontRight",
        "rearLeft",
        "rearRight",
      ]);
      expect(dimensions.frontTrackM).toBeCloseTo(
        Math.abs(
          dimensions.hardpointsM.frontLeft[0] -
            dimensions.hardpointsM.frontRight[0],
        ),
        6,
      );
      expect(dimensions.rearTrackM).toBeCloseTo(
        Math.abs(
          dimensions.hardpointsM.rearLeft[0] -
            dimensions.hardpointsM.rearRight[0],
        ),
        6,
      );
      expect(dimensions.wheelbaseM).toBeCloseTo(
        dimensions.hardpointsM.frontLeft[2] -
          dimensions.hardpointsM.rearLeft[2],
        6,
      );
    }
  });
});
