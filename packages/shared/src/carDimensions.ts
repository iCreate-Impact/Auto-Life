/**
 * Provisional, authoritative-for-modelling car dimensions.
 *
 * This table is the handoff contract for the art/content workstream. The final
 * car JSON must use the same wheel ids and hardpoints. Kestrel values are read
 * from the existing prototype JSON and must not move. The other three cars are
 * provisional until their full definitions land in M4, but B may model against
 * these numbers now.
 *
 * Axes: +X left, +Y up, +Z forward. Track width is measured between wheel
 * centres, not tyre outer edges.
 */

import { CAR_WHEEL_IDS, type CarWheelId, type Vec3 } from "./carDefinition";

export interface CarDimensions {
  readonly carId: string;
  readonly name: string;
  readonly classId: string;
  readonly status: "existing" | "provisional";
  readonly wheelbaseM: number;
  readonly frontTrackM: number;
  readonly rearTrackM: number;
  readonly wheelRadiusM: number;
  readonly wheelWidthM: number;
  readonly wheelIds: readonly CarWheelId[];
  readonly hardpointsM: Readonly<Record<CarWheelId, Vec3>>;
}

export const CAR_DIMENSIONS: readonly CarDimensions[] = [
  {
    carId: "kestrel-240",
    name: "Kestrel 240",
    classId: "sport-coupe",
    status: "existing",
    wheelbaseM: 2.58,
    frontTrackM: 1.64,
    rearTrackM: 1.64,
    wheelRadiusM: 0.32,
    wheelWidthM: 0.24,
    wheelIds: CAR_WHEEL_IDS,
    hardpointsM: {
      frontLeft: [0.82, 0, 1.28],
      frontRight: [-0.82, 0, 1.28],
      rearLeft: [0.82, 0, -1.3],
      rearRight: [-0.82, 0, -1.3],
    },
  },
  {
    carId: "pipit-130",
    name: "Pipit 130",
    classId: "fwd-hatch",
    status: "provisional",
    wheelbaseM: 2.5,
    frontTrackM: 1.5,
    rearTrackM: 1.5,
    wheelRadiusM: 0.3,
    wheelWidthM: 0.22,
    wheelIds: CAR_WHEEL_IDS,
    hardpointsM: {
      frontLeft: [0.75, 0, 1.22],
      frontRight: [-0.75, 0, 1.22],
      rearLeft: [0.75, 0, -1.28],
      rearRight: [-0.75, 0, -1.28],
    },
  },
  {
    carId: "varek-320",
    name: "Varek 320",
    classId: "awd-turbo-sedan",
    status: "provisional",
    wheelbaseM: 2.72,
    frontTrackM: 1.6,
    rearTrackM: 1.6,
    wheelRadiusM: 0.33,
    wheelWidthM: 0.25,
    wheelIds: CAR_WHEEL_IDS,
    hardpointsM: {
      frontLeft: [0.8, 0, 1.35],
      frontRight: [-0.8, 0, 1.35],
      rearLeft: [0.8, 0, -1.37],
      rearRight: [-0.8, 0, -1.37],
    },
  },
  {
    carId: "solenne-gt",
    name: "Solenne GT",
    classId: "gt-aero",
    status: "provisional",
    wheelbaseM: 2.66,
    frontTrackM: 1.7,
    rearTrackM: 1.7,
    wheelRadiusM: 0.34,
    wheelWidthM: 0.28,
    wheelIds: CAR_WHEEL_IDS,
    hardpointsM: {
      frontLeft: [0.85, 0, 1.28],
      frontRight: [-0.85, 0, 1.28],
      rearLeft: [0.85, 0, -1.38],
      rearRight: [-0.85, 0, -1.38],
    },
  },
];

export function carDimensionsById(carId: string): CarDimensions {
  const dimensions = CAR_DIMENSIONS.find((entry) => entry.carId === carId);
  if (!dimensions) {
    throw new Error(`Unknown car dimensions: ${carId}.`);
  }
  return dimensions;
}
