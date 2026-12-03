import type { TrackDefinition } from "../trackDefinition";
import { validateTrackDefinition } from "../trackValidation";

/**
 * A small, original test circuit used by M2a before B's final environment
 * art and Solaria GP data arrive. It is deliberately short and low-detail:
 * one long start straight, a banked right-hander, a tighter left-hander and a
 * final return straight. The car spawns at the origin facing +Z, matching
 * `PROTOTYPE_CAR_SPAWN`.
 *
 * The track is data, not renderer geometry. Physics and rendering both consume
 * the sampled centreline; see `buildTrackMesh` and `createTrackColliders`.
 */
export const PLACEHOLDER_TRACK: TrackDefinition = validateTrackDefinition({
  schemaVersion: 1,
  id: "test-loop",
  revision: 1,
  name: "Test Loop",
  kind: "circuit",
  closed: true,
  spline: {
    interpolation: "centripetal-catmull-rom",
    sampleSpacingM: 2,
    points: [
      { positionM: [0, 0, 0], widthM: 14, bankingRad: 0 },
      { positionM: [0, 0, 90], widthM: 14, bankingRad: 0 },
      { positionM: [-8, 0.4, 140], widthM: 14, bankingRad: 0.1 },
      { positionM: [-35, 1.5, 175], widthM: 14, bankingRad: 0.18 },
      { positionM: [-80, 2.4, 180], widthM: 14, bankingRad: 0.12 },
      { positionM: [-115, 2.0, 155], widthM: 14, bankingRad: 0.02 },
      { positionM: [-130, 1.0, 105], widthM: 14, bankingRad: -0.08 },
      { positionM: [-120, 0.2, 50], widthM: 14, bankingRad: -0.12 },
      { positionM: [-85, 0, 10], widthM: 14, bankingRad: -0.04 },
      { positionM: [-40, 0, -20], widthM: 14, bankingRad: 0 },
      { positionM: [-10, 0, -30], widthM: 14, bankingRad: 0 },
    ],
  },
  gates: [
    {
      id: "start-finish",
      kind: "startFinish",
      sM: 0,
      widthM: 14,
      heightM: 6,
    },
    {
      id: "sector-1",
      kind: "sector",
      sM: 210,
      widthM: 14,
      heightM: 6,
    },
    {
      id: "sector-2",
      kind: "sector",
      sM: 430,
      widthM: 14,
      heightM: 6,
    },
  ],
  sectors: [
    { index: 1, startGateId: "start-finish", endGateId: "sector-1" },
    { index: 2, startGateId: "sector-1", endGateId: "sector-2" },
    { index: 3, startGateId: "sector-2", endGateId: "start-finish" },
  ],
  surfaces: [
    {
      id: "asphalt-main",
      surface: "asphalt",
      sStartM: 0,
      sEndM: 558.1306,
    },
  ],
  kerbs: [
    {
      side: "left",
      sStartM: 100,
      sEndM: 250,
      widthM: 1.2,
      heightM: 0.06,
    },
    {
      side: "right",
      sStartM: 340,
      sEndM: 470,
      widthM: 1.2,
      heightM: 0.06,
    },
  ],
  walls: [
    {
      side: "left",
      sStartM: 120,
      sEndM: 280,
      offsetM: 2.5,
      heightM: 1.1,
    },
    {
      side: "right",
      sStartM: 320,
      sEndM: 480,
      offsetM: 2.5,
      heightM: 1.1,
    },
  ],
  boundsM: {
    min: [-160, -5, -60],
    max: [40, 20, 220],
  },
});
