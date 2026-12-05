/**
 * Versioned track definition shared by renderer, physics, timing and content.
 *
 * The centreline is a centripetal Catmull-Rom spline (alpha = 0.5) sampled
 * deterministically at `spline.sampleSpacingM`. Width and banking are linear
 * between control points. Open tracks duplicate the first/last control point
 * for the endpoint tangent; closed tracks wrap without duplicating a point.
 * Gate positions, sector splits and surface zones are measured in metres along
 * the sampled centreline (`sM`), starting at 0.
 *
 * The sampling implementation lives in trackGeometry.ts and is the reference
 * for B, the renderer and ghost playback. Do not replace it with a renderer-
 * specific spline.
 */

import type { Vec3 } from "./carDefinition";

export const TRACK_SCHEMA_VERSION = 1;
export const TRACK_INTERPOLATION = "centripetal-catmull-rom" as const;

export type TrackKind = "circuit" | "hillclimb";
export type TrackSurfaceKind =
  | "asphalt"
  | "wetAsphalt"
  | "kerb"
  | "grass"
  | "dirt"
  | "gravel"
  | "concrete";
export type TrackGateKind =
  | "start"
  | "finish"
  | "startFinish"
  | "sector"
  | "split";
export type TrackSide = "left" | "right";

export interface TrackControlPoint {
  readonly positionM: Vec3;
  readonly widthM: number;
  /** Positive banking raises the left edge of the track. */
  readonly bankingRad: number;
}

export interface TrackSplineDefinition {
  readonly interpolation: typeof TRACK_INTERPOLATION;
  readonly sampleSpacingM: number;
  readonly points: readonly TrackControlPoint[];
}

export interface TrackGate {
  readonly id: string;
  readonly kind: TrackGateKind;
  readonly sM: number;
  readonly widthM: number;
  readonly heightM: number;
}

export interface TrackSector {
  readonly index: number;
  readonly startGateId: string;
  readonly endGateId: string;
}

export interface TrackSurfaceZone {
  readonly id: string;
  readonly surface: TrackSurfaceKind;
  readonly sStartM: number;
  readonly sEndM: number;
}

export interface TrackKerb {
  readonly side: TrackSide;
  readonly sStartM: number;
  readonly sEndM: number;
  readonly widthM: number;
  readonly heightM: number;
}

export interface TrackWall {
  readonly side: TrackSide;
  readonly sStartM: number;
  readonly sEndM: number;
  readonly offsetM: number;
  readonly heightM: number;
}

export interface TrackBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

export interface TrackPitBox {
  readonly id: string;
  readonly sM: number;
  /** Lateral offset from the racing centreline. Positive is left. */
  readonly offsetM: number;
}

export interface TrackPitLane {
  readonly entrySM: number;
  readonly exitSM: number;
  readonly speedLimitKph: number;
  readonly widthM: number;
  /** Which side of the racing surface the pit lane runs along. */
  readonly side: TrackSide;
  /** Lateral offset of the pit-lane centreline from the racing centreline. */
  readonly offsetM: number;
  readonly boxes: readonly TrackPitBox[];
}

export interface TrackRacingLinePoint {
  readonly sM: number;
  readonly offsetM: number;
}

export interface TrackDefinition {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly kind: TrackKind;
  readonly closed: boolean;
  readonly spline: TrackSplineDefinition;
  readonly gates: readonly TrackGate[];
  readonly sectors: readonly TrackSector[];
  readonly surfaces: readonly TrackSurfaceZone[];
  readonly kerbs: readonly TrackKerb[];
  readonly walls: readonly TrackWall[];
  readonly boundsM: TrackBounds;
  readonly pitLane?: TrackPitLane;
  readonly racingLine?: readonly TrackRacingLinePoint[];
}
