/** Session state-machine and rules shared by the worker, HUD and results. */

import type { LapInvalidReason, LapSummary, SessionKind } from "./lap";

export const SESSION_SCHEMA_VERSION = 1;

export type SessionPhase =
  | "loading"
  | "countdown"
  | "running"
  | "finished"
  | "paused";

export interface SessionRules {
  readonly kind: SessionKind;
  readonly countdownSeconds: number;
  readonly lapLimit: number | null;
  readonly timeLimitSeconds: number | null;
  readonly rollingStart: boolean;
  readonly pitSpeedLimitKph: number;
  readonly trackLimits: {
    readonly maxLateralOffsetM: number;
    readonly maxWallContactSeconds: number;
    readonly wrongWaySeconds: number;
    /** Grace time with all four wheels off before the lap is invalidated. */
    readonly maxOffTrackSeconds: number;
  };
}

export interface SessionSnapshot {
  readonly schemaVersion: 1;
  readonly phase: SessionPhase;
  readonly sessionTimeSeconds: number;
  readonly currentLapNumber: number;
  readonly currentLapTimeSeconds: number;
  readonly currentSectorIndex: number;
  readonly currentSectorTimeSeconds: number;
  readonly currentLapInvalidReasons: readonly LapInvalidReason[];
  readonly completedLaps: readonly LapSummary[];
  readonly lastLap: LapSummary | null;
  readonly bestLapTimeSeconds: number | null;
  readonly bestLapNumber: number | null;
  readonly countdownRemainingSeconds: number;
  readonly pitLimiterActive: boolean;
  readonly pitSpeeding: boolean;
  readonly offTrack: boolean;
  readonly distanceTravelledM: number;
}
