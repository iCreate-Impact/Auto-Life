import type { TrackDefinition, TrackSplineDefinition } from "../trackDefinition";
import { sampleTrackSpline } from "../trackGeometry";
import { validateTrackDefinition } from "../trackValidation";

/**
 * Solaria GP: the first authored full-length circuit.
 *
 * It is deliberately data-only. The same centripetal centreline drives the
 * renderer, the Rapier colliders and race timing. The lap starts on a long
 * straight at the origin, climbs through the north complex, descends on the
 * west side, runs through a low south section and returns to the start line.
 *
 * Corner count below refers to the marked, named corners in the layout, not
 * every small radius change in the spline.
 */
export const SOLARIA_GP_CORNER_COUNT = 14;

const SOLARIA_SPLINE: TrackSplineDefinition = {
  interpolation: "centripetal-catmull-rom",
  sampleSpacingM: 2,
  points: [
    { positionM: [0, 0, 0], widthM: 18, bankingRad: 0 },
    { positionM: [0, 2, 300], widthM: 18, bankingRad: 0 },
    { positionM: [0, 5, 620], widthM: 18, bankingRad: -0.02 },
    { positionM: [5, 7, 760], widthM: 18, bankingRad: -0.05 },
    { positionM: [-50, 9, 860], widthM: 17, bankingRad: -0.08 },
    { positionM: [-160, 10, 930], widthM: 17, bankingRad: -0.12 },
    { positionM: [-300, 11, 970], widthM: 16, bankingRad: -0.1 },
    { positionM: [-430, 12, 980], widthM: 16, bankingRad: -0.04 },
    { positionM: [-520, 13, 960], widthM: 15, bankingRad: 0.04 },
    { positionM: [-600, 14, 920], widthM: 15, bankingRad: 0.1 },
    { positionM: [-690, 15, 900], widthM: 14, bankingRad: 0.12 },
    { positionM: [-780, 16, 910], widthM: 14, bankingRad: 0.08 },
    { positionM: [-870, 17, 890], widthM: 14, bankingRad: 0 },
    { positionM: [-960, 18, 860], widthM: 15, bankingRad: -0.06 },
    { positionM: [-1060, 19, 840], widthM: 15, bankingRad: -0.1 },
    { positionM: [-1160, 20, 790], widthM: 16, bankingRad: -0.12 },
    { positionM: [-1240, 21, 710], widthM: 17, bankingRad: -0.08 },
    { positionM: [-1280, 22, 610], widthM: 18, bankingRad: 0 },
    { positionM: [-1300, 22.5, 480], widthM: 18, bankingRad: 0.04 },
    { positionM: [-1310, 22.5, 340], widthM: 18, bankingRad: 0.06 },
    { positionM: [-1300, 22, 200], widthM: 17, bankingRad: 0.08 },
    { positionM: [-1280, 21, 80], widthM: 17, bankingRad: 0.06 },
    { positionM: [-1250, 20, -40], widthM: 16, bankingRad: 0.02 },
    { positionM: [-1200, 18, -170], widthM: 16, bankingRad: -0.04 },
    { positionM: [-1100, 16, -270], widthM: 17, bankingRad: -0.08 },
    { positionM: [-980, 14, -330], widthM: 18, bankingRad: -0.06 },
    { positionM: [-850, 12, -360], widthM: 18, bankingRad: 0 },
    { positionM: [-700, 10, -370], widthM: 18, bankingRad: 0.02 },
    { positionM: [-560, 8, -360], widthM: 17, bankingRad: 0.04 },
    { positionM: [-430, 7, -340], widthM: 17, bankingRad: 0.02 },
    { positionM: [-300, 6, -340], widthM: 18, bankingRad: 0 },
    { positionM: [-180, 5, -320], widthM: 18, bankingRad: 0.04 },
    { positionM: [-80, 3.5, -270], widthM: 18, bankingRad: 0.08 },
    { positionM: [-20, 2.5, -180], widthM: 18, bankingRad: 0.05 },
    { positionM: [0, 1.5, -90], widthM: 18, bankingRad: 0 },
  ],
};

export const SOLARIA_GP_LENGTH_M = sampleTrackSpline(
  SOLARIA_SPLINE,
  true,
).lengthM;

const lengthM = SOLARIA_GP_LENGTH_M;
const wetStartM = lengthM * 0.58;
const wetEndM = lengthM * 0.62;
const pitEntryM = Math.max(0, lengthM - 220);
const pitBoxStartM = Math.max(0, lengthM - 180);
const pitOffsetM = -20;

export const SOLARIA_GP: TrackDefinition = validateTrackDefinition({
  schemaVersion: 1,
  id: "solaria-gp",
  revision: 1,
  name: "Solaria GP",
  kind: "circuit",
  closed: true,
  spline: SOLARIA_SPLINE,
  gates: [
    {
      id: "start-finish",
      kind: "startFinish",
      sM: 0,
      widthM: 20,
      heightM: 8,
    },
    {
      id: "sector-1",
      kind: "sector",
      sM: lengthM / 3,
      widthM: 20,
      heightM: 8,
    },
    {
      id: "sector-2",
      kind: "sector",
      sM: (lengthM * 2) / 3,
      widthM: 20,
      heightM: 8,
    },
  ],
  sectors: [
    { index: 1, startGateId: "start-finish", endGateId: "sector-1" },
    { index: 2, startGateId: "sector-1", endGateId: "sector-2" },
    { index: 3, startGateId: "sector-2", endGateId: "start-finish" },
  ],
  surfaces: [
    { id: "asphalt-north", surface: "asphalt", sStartM: 0, sEndM: wetStartM },
    {
      id: "wet-south",
      surface: "wetAsphalt",
      sStartM: wetStartM,
      sEndM: wetEndM,
    },
    {
      id: "asphalt-return",
      surface: "asphalt",
      sStartM: wetEndM,
      sEndM: lengthM,
    },
  ],
  kerbs: [
    { side: "left", sStartM: lengthM * 0.16, sEndM: lengthM * 0.2, widthM: 1.2, heightM: 0.06 },
    { side: "right", sStartM: lengthM * 0.2, sEndM: lengthM * 0.24, widthM: 1.2, heightM: 0.06 },
    { side: "left", sStartM: lengthM * 0.32, sEndM: lengthM * 0.36, widthM: 1.2, heightM: 0.06 },
    { side: "right", sStartM: lengthM * 0.4, sEndM: lengthM * 0.44, widthM: 1.2, heightM: 0.06 },
    { side: "left", sStartM: lengthM * 0.55, sEndM: lengthM * 0.6, widthM: 1.2, heightM: 0.06 },
    { side: "right", sStartM: lengthM * 0.6, sEndM: lengthM * 0.64, widthM: 1.2, heightM: 0.06 },
    { side: "left", sStartM: lengthM * 0.72, sEndM: lengthM * 0.76, widthM: 1.2, heightM: 0.06 },
    { side: "right", sStartM: lengthM * 0.78, sEndM: lengthM * 0.82, widthM: 1.2, heightM: 0.06 },
    { side: "left", sStartM: lengthM * 0.86, sEndM: lengthM * 0.9, widthM: 1.2, heightM: 0.06 },
    { side: "right", sStartM: lengthM * 0.92, sEndM: lengthM * 0.96, widthM: 1.2, heightM: 0.06 },
  ],
  walls: [
    { side: "left", sStartM: lengthM * 0.18, sEndM: lengthM * 0.25, offsetM: 3, heightM: 1.1 },
    { side: "right", sStartM: lengthM * 0.34, sEndM: lengthM * 0.44, offsetM: 3, heightM: 1.1 },
    { side: "left", sStartM: lengthM * 0.58, sEndM: lengthM * 0.68, offsetM: 3, heightM: 1.1 },
    { side: "right", sStartM: lengthM * 0.8, sEndM: lengthM * 0.9, offsetM: 3, heightM: 1.1 },
  ],
  boundsM: {
    min: [-1450, -5, -500],
    max: [100, 35, 1050],
  },
  pitLane: {
    entrySM: pitEntryM,
    exitSM: 120,
    speedLimitKph: 60,
    widthM: 10,
    side: "right",
    offsetM: 20,
    boxes: Array.from({ length: 7 }, (_, index) => ({
      id: `pit-box-${index + 1}`,
      sM: pitBoxStartM + index * 25,
      offsetM: pitOffsetM,
    })),
  },
});
