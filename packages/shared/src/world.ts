/**
 * Static world definition shared by rendering and physics. Units are metres.
 * Right-handed axes: +X left, +Y up, +Z forward, matching Three.js and Rapier.
 */

export interface WorldObstacle {
  readonly id: string;
  readonly positionM: readonly [number, number, number];
  readonly halfExtentsM: readonly [number, number, number];
  readonly color: number;
}

export const GROUND_SIZE_M = 500;

/**
 * Chassis-reference spawn height at the static suspension compression point.
 * Must stay aligned with the car definition and the visual wheel hardpoints.
 */
export const CAR_SPAWN = {
  positionM: [0, 0.54, 0] as const,
  yawRad: 0,
};

/** Boxes clear of the spawn and the temporary preview orbit (18 m radius). */
export const WORLD_OBSTACLES: readonly WorldObstacle[] = [
  {
    id: "block-a",
    positionM: [-18, 1, 16],
    halfExtentsM: [2, 1, 2],
    color: 0xb95635,
  },
  {
    id: "block-b",
    positionM: [20, 0.75, 22],
    halfExtentsM: [1.5, 0.75, 3.5],
    color: 0x3e6d8c,
  },
  {
    id: "block-c",
    positionM: [30, 1.5, -14],
    halfExtentsM: [4, 1.5, 1],
    color: 0x71804d,
  },
  {
    id: "block-d",
    positionM: [-28, 0.6, -24],
    halfExtentsM: [3, 0.6, 3],
    color: 0x8a6b3f,
  },
  {
    id: "block-e",
    positionM: [0, 1.2, 46],
    halfExtentsM: [5, 1.2, 1],
    color: 0x535963,
  },
];
