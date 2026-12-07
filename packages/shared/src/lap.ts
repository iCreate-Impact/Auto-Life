/** Versioned lap and sector timing records. Times are seconds. */

export const LAP_SCHEMA_VERSION = 2;

export type LapInvalidReason =
  | "offTrack"
  | "wallContact"
  | "carContact"
  | "pitLane"
  | "inLap"
  | "outLap"
  | "wrongWay"
  | "reset"
  | "shortcut"
  | "incomplete";

export interface SectorTime {
  readonly index: number;
  /** Null while the sector is still open or was never completed. */
  readonly timeSeconds: number | null;
  readonly valid: boolean;
}

export interface LapSummary {
  readonly schemaVersion: 2;
  readonly lapNumber: number;
  readonly trackId: string;
  readonly trackRevision: number;
  readonly carId: string;
  readonly setupHash: string;
  readonly lapTimeSeconds: number | null;
  readonly sectors: readonly SectorTime[];
  readonly valid: boolean;
  readonly invalidReasons: readonly LapInvalidReason[];
  readonly topSpeedMs: number;
  /** Simulation tick at which this lap's timing window began. */
  readonly startTick: number;
  readonly finishTick: number | null;
}

export type SessionKind = "practice" | "timeAttack" | "hillclimb";
