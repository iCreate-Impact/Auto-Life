import {
  PROTOTYPE_CAR_DEFINITION,
  type CarDefinition,
  type CarWheelId,
} from "@auto-life/shared";

/**
 * Visual-only body proportions. Wheel hardpoints, tire sizes and suspension
 * travel come from the shared car definition so the renderer and physics use
 * the same attachment points.
 */
export interface WheelVisualSpec {
  readonly id: CarWheelId;
  readonly hardpointM: readonly [number, number, number];
  readonly steerable: boolean;
  readonly radiusM: number;
  readonly widthM: number;
}

export interface CarVisualSpec {
  readonly bodySizeM: readonly [number, number, number];
  readonly bodyCenterM: readonly [number, number, number];
  readonly cabinSizeM: readonly [number, number, number];
  readonly cabinCenterM: readonly [number, number, number];
  readonly suspensionRestLengthM: number;
  readonly wheels: readonly WheelVisualSpec[];
}

export function createCarVisualSpec(car: CarDefinition): CarVisualSpec {
  const [bodyWidthM, bodyHeightM, bodyLengthM] =
    car.chassis.halfExtentsM.map((value) => value * 2) as [
      number,
      number,
      number,
    ];

  return {
    bodySizeM: [bodyWidthM, bodyHeightM, bodyLengthM],
    bodyCenterM: car.chassis.colliderCenterM,
    cabinSizeM: [bodyWidthM * 0.82, 0.36, bodyLengthM * 0.49],
    cabinCenterM: [
      car.chassis.colliderCenterM[0],
      car.chassis.colliderCenterM[1] +
        bodyHeightM * 0.5 +
        0.12,
      car.chassis.colliderCenterM[2] - bodyLengthM * 0.14,
    ],
    suspensionRestLengthM: car.suspension.restLengthM,
    wheels: car.wheels.map((wheel) => ({
      id: wheel.id,
      hardpointM: wheel.hardpointM,
      steerable: wheel.steerable,
      radiusM: wheel.radiusM,
      widthM: wheel.widthM,
    })),
  };
}

export const PROTOTYPE_CAR_VISUAL: CarVisualSpec = createCarVisualSpec(
  PROTOTYPE_CAR_DEFINITION,
);
