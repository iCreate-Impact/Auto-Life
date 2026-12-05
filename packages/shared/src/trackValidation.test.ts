import { describe, expect, it } from "vitest";

import type {
  TrackDefinition,
  TrackGate,
  TrackSplineDefinition,
} from "./trackDefinition";
import { sampleTrackSpline } from "./trackGeometry";
import { validateTrackDefinition } from "./trackValidation";

function spline(): TrackSplineDefinition {
  return {
    interpolation: "centripetal-catmull-rom",
    sampleSpacingM: 5,
    points: [
      { positionM: [0, 0, 0], widthM: 12, bankingRad: 0 },
      { positionM: [100, 0, 0], widthM: 12, bankingRad: 0 },
      { positionM: [100, 0, 60], widthM: 12, bankingRad: 0.03 },
      { positionM: [0, 0, 60], widthM: 12, bankingRad: 0 },
    ],
  };
}

function gates(lengthM: number): TrackGate[] {
  return [
    { id: "start-finish", kind: "startFinish", sM: 0, widthM: 12, heightM: 6 },
    {
      id: "sector-1",
      kind: "sector",
      sM: lengthM * 0.33,
      widthM: 12,
      heightM: 6,
    },
    {
      id: "sector-2",
      kind: "sector",
      sM: lengthM * 0.66,
      widthM: 12,
      heightM: 6,
    },
  ];
}

function hillclimbInput(): Record<string, unknown> {
  const trackSpline: TrackSplineDefinition = {
    interpolation: "centripetal-catmull-rom",
    sampleSpacingM: 5,
    points: [
      { positionM: [0, 0, 0], widthM: 9, bankingRad: 0 },
      { positionM: [0, 15, 100], widthM: 9, bankingRad: 0.02 },
      { positionM: [0, 35, 200], widthM: 9, bankingRad: 0 },
    ],
  };
  const lengthM = sampleTrackSpline(trackSpline, false).lengthM;
  return {
    schemaVersion: 1,
    id: "test-hill",
    revision: 1,
    name: "Test Hill",
    kind: "hillclimb",
    closed: false,
    spline: trackSpline,
    gates: [
      { id: "start", kind: "start", sM: 0, widthM: 9, heightM: 6 },
      { id: "sector-1", kind: "sector", sM: lengthM * 0.5, widthM: 9, heightM: 6 },
      { id: "finish", kind: "finish", sM: lengthM, widthM: 9, heightM: 6 },
    ],
    sectors: [
      { index: 1, startGateId: "start", endGateId: "sector-1" },
      { index: 2, startGateId: "sector-1", endGateId: "finish" },
    ],
    surfaces: [
      { id: "asphalt", surface: "asphalt", sStartM: 0, sEndM: lengthM },
    ],
    kerbs: [],
    walls: [],
    boundsM: { min: [-20, -5, -20], max: [20, 55, 240] },
  };
}

function trackInput(): Record<string, unknown> {
  const trackSpline = spline();
  const lengthM = sampleTrackSpline(trackSpline, true).lengthM;
  return {
    schemaVersion: 1,
    id: "test-circuit",
    revision: 1,
    name: "Test Circuit",
    kind: "circuit",
    closed: true,
    spline: trackSpline,
    gates: gates(lengthM),
    sectors: [
      { index: 1, startGateId: "start-finish", endGateId: "sector-1" },
      { index: 2, startGateId: "sector-1", endGateId: "sector-2" },
      { index: 3, startGateId: "sector-2", endGateId: "start-finish" },
    ],
    surfaces: [
      {
        id: "asphalt",
        surface: "asphalt",
        sStartM: 0,
        sEndM: lengthM,
      },
    ],
    kerbs: [],
    walls: [],
    boundsM: {
      min: [-30, -5, -30],
      max: [130, 5, 90],
    },
  };
}

describe("track definition validation", () => {
  it("accepts a well-formed circuit", () => {
    const track = validateTrackDefinition(trackInput());
    expect(track.id).toBe("test-circuit");
    expect(track.kind).toBe("circuit");
    expect(track.closed).toBe(true);
    expect(track.sectors).toHaveLength(3);
  });

  it("accepts an open hillclimb with start and finish gates", () => {
    const track = validateTrackDefinition(hillclimbInput());
    expect(track.kind).toBe("hillclimb");
    expect(track.closed).toBe(false);
    expect(track.sectors).toHaveLength(2);
  });

  it("rejects a non-contract interpolation", () => {
    const input = trackInput();
    (input.spline as Record<string, unknown>).interpolation = "linear";
    expect(() => validateTrackDefinition(input)).toThrow(
      /interpolation.*centripetal/i,
    );
  });

  it("rejects a gate past the sampled length", () => {
    const input = trackInput();
    const gateList = input.gates as Array<Record<string, unknown>>;
    gateList[1].sM = 10_000;
    expect(() => validateTrackDefinition(input)).toThrow(/sM/);
  });

  it("rejects overlapping surface zones", () => {
    const input = trackInput();
    const lengthM = sampleTrackSpline(spline(), true).lengthM;
    input.surfaces = [
      { id: "asphalt", surface: "asphalt", sStartM: 0, sEndM: lengthM },
      { id: "kerb", surface: "kerb", sStartM: 10, sEndM: 20 },
    ];
    expect(() => validateTrackDefinition(input)).toThrow(/overlap/);
  });

  it("rejects a gap in the surface zones", () => {
    const input = trackInput();
    const lengthM = sampleTrackSpline(spline(), true).lengthM;
    input.surfaces = [
      { id: "asphalt-a", surface: "asphalt", sStartM: 0, sEndM: lengthM * 0.5 },
      {
        id: "asphalt-b",
        surface: "asphalt",
        sStartM: lengthM * 0.5 + 10,
        sEndM: lengthM,
      },
    ];
    expect(() => validateTrackDefinition(input)).toThrow(/gap/);
  });

  it("rejects a sector chain that does not share gates", () => {
    const input = trackInput();
    const sectors = input.sectors as Array<Record<string, unknown>>;
    sectors[1].startGateId = "start-finish";
    expect(() => validateTrackDefinition(input)).toThrow(/previous sector/);
  });

  it("validates pit boxes against the pit-lane side and width", () => {
    const input = trackInput();
    const lengthM = sampleTrackSpline(spline(), true).lengthM;
    input.pitLane = {
      entrySM: lengthM - 100,
      exitSM: 50,
      speedLimitKph: 60,
      widthM: 10,
      side: "right",
      offsetM: 20,
      boxes: [{ id: "box-1", sM: lengthM - 70, offsetM: 20 }],
    };
    expect(() => validateTrackDefinition(input)).toThrow(/outside the pit lane/);
    (input.pitLane as { boxes: Array<Record<string, unknown>> }).boxes[0].offsetM =
      -20;
    const track = validateTrackDefinition(input);
    expect(track.pitLane?.boxes).toHaveLength(1);
  });

  it("rejects a circuit with separate start and finish gates", () => {
    const input = trackInput();
    const gateList = input.gates as Array<Record<string, unknown>>;
    gateList.push({
      id: "finish",
      kind: "finish",
      sM: 10,
      widthM: 12,
      heightM: 6,
    });
    expect(() => validateTrackDefinition(input)).toThrow(/startFinish/);
  });

  it("keeps the returned definition typed and closed", () => {
    const track: TrackDefinition = validateTrackDefinition(trackInput());
    expect(track.schemaVersion).toBe(1);
    expect(track.boundsM.max[0]).toBe(130);
  });
});
