/**
 * Visual-only placeholder dimensions. Chunk 4 replaces this with dimensions
 * sourced from the shared car definition so physics and rendering agree.
 */
export interface WheelVisualSpec {
  readonly id: "frontLeft" | "frontRight" | "rearLeft" | "rearRight";
  readonly hardpointM: readonly [number, number, number];
  readonly steerable: boolean;
}

export interface CarVisualSpec {
  readonly bodySizeM: readonly [number, number, number];
  readonly bodyCenterM: readonly [number, number, number];
  readonly cabinSizeM: readonly [number, number, number];
  readonly cabinCenterM: readonly [number, number, number];
  readonly wheelRadiusM: number;
  readonly wheelWidthM: number;
  readonly suspensionRestLengthM: number;
  readonly wheels: readonly WheelVisualSpec[];
}

export const PROTOTYPE_CAR_VISUAL: CarVisualSpec = {
  bodySizeM: [1.78, 0.42, 4.1],
  bodyCenterM: [0, -0.02, 0],
  cabinSizeM: [1.46, 0.36, 1.95],
  cabinCenterM: [0, 0.28, -0.28],
  wheelRadiusM: 0.32,
  wheelWidthM: 0.24,
  suspensionRestLengthM: 0.27,
  wheels: [
    {
      id: "frontLeft",
      hardpointM: [0.85, 0.05, 1.25],
      steerable: true,
    },
    {
      id: "frontRight",
      hardpointM: [-0.85, 0.05, 1.25],
      steerable: true,
    },
    {
      id: "rearLeft",
      hardpointM: [0.85, 0.05, -1.3],
      steerable: false,
    },
    {
      id: "rearRight",
      hardpointM: [-0.85, 0.05, -1.3],
      steerable: false,
    },
  ],
};
