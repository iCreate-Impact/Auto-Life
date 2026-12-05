import { LAP_SCHEMA_VERSION, type LapInvalidReason, type LapSummary, type SectorTime } from "./lap";
import { SESSION_SCHEMA_VERSION, type SessionPhase, type SessionRules, type SessionSnapshot } from "./session";
import type { TrackDefinition, TrackPitLane, TrackSurfaceKind } from "./trackDefinition";
import { forwardDeltaS, TrackProjector } from "./trackProjection";
import type { Vec3 } from "./carDefinition";

export const RACE_SESSION_VERSION = 1;

export interface RaceWheelSample {
  contact: boolean;
  surface: TrackSurfaceKind;
}

export interface RaceVehicleSample {
  tick: number;
  timeSeconds: number;
  position: [number, number, number];
  forward: [number, number, number];
  speedMs: number;
  wheels: RaceWheelSample[];
}

export interface RaceSessionOptions {
  readonly carId: string;
  readonly setupHash: string;
  readonly rules: SessionRules;
}

interface SectorTarget {
  readonly sectorIndex: number;
  readonly sM: number;
}

const EPSILON = 1e-6;
const MIN_PROGRESS_JUMP_M = 4;
const WRONG_WAY_SPEED_MS = 3;
const PIT_SPEED_GRACE_KPH = 2;

export function createRaceVehicleSample(): RaceVehicleSample {
  return {
    tick: 0,
    timeSeconds: 0,
    position: [0, 0, 0],
    forward: [0, 0, 1],
    speedMs: 0,
    wheels: Array.from({ length: 4 }, () => ({
      contact: false,
      surface: "asphalt" as TrackSurfaceKind,
    })),
  };
}

/**
 * Pure, fixed-step race rules engine. It consumes simulation snapshots and
 * never reads wall-clock time, so a server can replay the same sample stream.
 */
export class RaceSession {
  readonly track: TrackDefinition;
  readonly rules: SessionRules;

  private readonly projector: TrackProjector;
  private readonly targets: readonly SectorTarget[];
  private readonly carId: string;
  private readonly setupHash: string;

  private phase: SessionPhase = "loading";
  private phaseBeforePause: SessionPhase = "countdown";
  private lastSampleTime: number | null = null;
  private lastTick = -1;
  private sessionTimeSeconds = 0;
  private countdownRemainingSeconds = 0;
  private lapStartSessionTime = 0;
  private sectorStartSessionTime = 0;
  private lapNumber = 1;
  private sectorIndex = 1;
  private nextTargetIndex = 0;
  private previousSM: number | null = null;
  private cumulativeS = 0;
  private lapStartCumulativeS = 0;
  private topSpeedMs = 0;
  private offTrackSeconds = 0;
  private wrongWaySeconds = 0;
  private pitSpeedingSeconds = 0;
  private offTrack = false;
  private pitLimiterActive = false;
  private pitSpeeding = false;
  private currentSectorTimes: SectorTime[] = [];
  private currentInvalidReasons: LapInvalidReason[] = [];
  private completedLaps: LapSummary[] = [];
  private bestLapTimeSeconds: number | null = null;
  private bestLapNumber: number | null = null;

  constructor(track: TrackDefinition, options: RaceSessionOptions) {
    this.track = track;
    this.rules = options.rules;
    this.carId = options.carId;
    this.setupHash = options.setupHash;
    this.projector = new TrackProjector(track);
    this.targets = buildSectorTargets(track, this.projector.lengthM);
  }

  start(): void {
    if (this.phase !== "loading") {
      return;
    }
    if (this.rules.countdownSeconds > 0) {
      this.phase = "countdown";
      this.countdownRemainingSeconds = this.rules.countdownSeconds;
    } else {
      this.enterRunning();
    }
  }

  pause(): void {
    if (this.phase === "running" || this.phase === "countdown") {
      this.phaseBeforePause = this.phase;
      this.phase = "paused";
    }
  }

  resume(): void {
    if (this.phase === "paused") {
      this.phase = this.phaseBeforePause;
    }
  }

  finish(): void {
    if (this.phase !== "finished") {
      this.phase = "finished";
    }
  }

  reset(): void {
    this.phase = "loading";
    this.lastSampleTime = null;
    this.lastTick = -1;
    this.sessionTimeSeconds = 0;
    this.countdownRemainingSeconds = 0;
    this.lapStartSessionTime = 0;
    this.sectorStartSessionTime = 0;
    this.lapNumber = 1;
    this.sectorIndex = 1;
    this.nextTargetIndex = 0;
    this.previousSM = null;
    this.cumulativeS = 0;
    this.lapStartCumulativeS = 0;
    this.topSpeedMs = 0;
    this.offTrackSeconds = 0;
    this.wrongWaySeconds = 0;
    this.pitSpeedingSeconds = 0;
    this.offTrack = false;
    this.pitLimiterActive = false;
    this.pitSpeeding = false;
    this.currentSectorTimes = [];
    this.currentInvalidReasons = [];
    this.completedLaps = [];
    this.bestLapTimeSeconds = null;
    this.bestLapNumber = null;
  }

  step(sample: RaceVehicleSample): void {
    if (sample.tick <= this.lastTick) {
      throw new Error("raceSession: sample ticks must increase.");
    }
    let dtSeconds = 0;
    if (this.lastSampleTime !== null) {
      dtSeconds = sample.timeSeconds - this.lastSampleTime;
      if (dtSeconds < -EPSILON) {
        throw new Error("raceSession: sample time went backwards.");
      }
      dtSeconds = Math.max(0, dtSeconds);
    }
    this.lastSampleTime = sample.timeSeconds;
    this.lastTick = sample.tick;

    if (this.phase === "countdown") {
      this.countdownRemainingSeconds = Math.max(
        0,
        this.countdownRemainingSeconds - dtSeconds,
      );
      if (this.countdownRemainingSeconds <= 0) {
        this.enterRunning();
      }
      return;
    }
    if (this.phase !== "running") {
      return;
    }

    this.sessionTimeSeconds += dtSeconds;
    this.topSpeedMs = Math.max(this.topSpeedMs, sample.speedMs);
    const projection = this.projector.project(
      sample.position,
      this.previousSM ?? undefined,
    );
    this.offTrack =
      sample.wheels.length === 4 &&
      !sample.wheels.some(isWheelOnTrack);
    this.updateTrackLimits(sample, projection.tangentM, dtSeconds);
    this.updatePitLane(
      projection.sM,
      projection.lateralM,
      sample.speedMs,
      dtSeconds,
    );
    this.updateProgress(sample, projection.sM, dtSeconds);
    this.updateSectorTargets(sample);

    if (
      this.rules.timeLimitSeconds !== null &&
      this.sessionTimeSeconds >= this.rules.timeLimitSeconds
    ) {
      this.finish();
    }
  }

  isPitLimiterActive(): boolean {
    return this.pitLimiterActive;
  }

  getSnapshot(): SessionSnapshot {
    const lastLap = this.completedLaps[this.completedLaps.length - 1] ?? null;
    const clockRunning =
      this.phase === "running" ||
      (this.phase === "paused" && this.phaseBeforePause === "running");
    return {
      schemaVersion: SESSION_SCHEMA_VERSION,
      phase: this.phase,
      sessionTimeSeconds: this.sessionTimeSeconds,
      currentLapNumber: this.lapNumber,
      currentLapTimeSeconds: clockRunning
        ? this.sessionTimeSeconds - this.lapStartSessionTime
        : 0,
      currentSectorIndex: this.sectorIndex,
      currentSectorTimeSeconds: clockRunning
        ? this.sessionTimeSeconds - this.sectorStartSessionTime
        : 0,
      currentLapInvalidReasons: [...this.currentInvalidReasons],
      completedLaps: [...this.completedLaps],
      lastLap,
      bestLapTimeSeconds: this.bestLapTimeSeconds,
      bestLapNumber: this.bestLapNumber,
      countdownRemainingSeconds: this.countdownRemainingSeconds,
      pitLimiterActive: this.pitLimiterActive,
      pitSpeeding: this.pitSpeeding,
      offTrack: this.offTrack,
      distanceTravelledM: this.cumulativeS,
    };
  }

  getCarId(): string {
    return this.carId;
  }

  getSetupHash(): string {
    return this.setupHash;
  }

  private enterRunning(): void {
    this.phase = "running";
    this.countdownRemainingSeconds = 0;
    this.sessionTimeSeconds = 0;
    this.lapStartSessionTime = 0;
    this.sectorStartSessionTime = 0;
    this.previousSM = null;
    this.cumulativeS = 0;
    this.lapStartCumulativeS = 0;
    this.nextTargetIndex = 0;
    this.sectorIndex = 1;
    this.currentSectorTimes = [];
    this.currentInvalidReasons = [];
    this.topSpeedMs = 0;
    this.offTrackSeconds = 0;
    this.wrongWaySeconds = 0;
    this.pitSpeedingSeconds = 0;
  }

  private updateTrackLimits(
    sample: RaceVehicleSample,
    tangentM: Vec3,
    dtSeconds: number,
  ): void {
    if (this.offTrack) {
      this.offTrackSeconds += dtSeconds;
      if (
        this.offTrackSeconds > this.rules.trackLimits.maxOffTrackSeconds
      ) {
        this.addReason("offTrack");
      }
    } else {
      this.offTrackSeconds = 0;
    }

    const forwardDot =
      sample.forward[0] * tangentM[0] +
      sample.forward[1] * tangentM[1] +
      sample.forward[2] * tangentM[2];
    if (sample.speedMs > WRONG_WAY_SPEED_MS && forwardDot < -0.5) {
      this.wrongWaySeconds += dtSeconds;
      if (
        this.wrongWaySeconds > this.rules.trackLimits.wrongWaySeconds
      ) {
        this.addReason("wrongWay");
      }
    } else {
      this.wrongWaySeconds = 0;
    }
  }

  private updatePitLane(
    sM: number,
    lateralM: number,
    speedMs: number,
    dtSeconds: number,
  ): void {
    const pitLane = this.track.pitLane;
    this.pitLimiterActive =
      pitLane !== undefined &&
      isPointInPitLane(pitLane, sM, lateralM);
    this.pitSpeeding = false;
    if (!this.pitLimiterActive || !pitLane) {
      this.pitSpeedingSeconds = 0;
      return;
    }
    const limitMs = pitLane.speedLimitKph / 3.6;
    this.pitSpeeding = speedMs > limitMs + PIT_SPEED_GRACE_KPH / 3.6;
    if (this.pitSpeeding) {
      this.pitSpeedingSeconds += dtSeconds;
      if (this.pitSpeedingSeconds > 0.5) {
        this.addReason("pitLane");
      }
    } else {
      this.pitSpeedingSeconds = 0;
    }
  }

  private updateProgress(
    sample: RaceVehicleSample,
    sM: number,
    dtSeconds: number,
  ): void {
    if (this.previousSM === null) {
      this.previousSM = sM;
      return;
    }
    const deltaS = forwardDeltaS(
      this.previousSM,
      sM,
      this.projector.lengthM,
    );
    const maxJumpM = Math.max(
      MIN_PROGRESS_JUMP_M,
      sample.speedMs * dtSeconds * 4 + 2,
    );
    if (Math.abs(deltaS) > maxJumpM) {
      this.addReason(deltaS > 0 ? "shortcut" : "reset");
    }
    this.previousSM = sM;
    this.cumulativeS += deltaS;
  }

  private updateSectorTargets(sample: RaceVehicleSample): void {
    let lapDistance = this.cumulativeS - this.lapStartCumulativeS;
    while (
      this.nextTargetIndex < this.targets.length &&
      lapDistance + EPSILON >= this.targets[this.nextTargetIndex].sM
    ) {
      const target = this.targets[this.nextTargetIndex];
      const sectorTimeSeconds =
        this.sessionTimeSeconds - this.sectorStartSessionTime;
      this.currentSectorTimes.push({
        index: target.sectorIndex,
        timeSeconds: sectorTimeSeconds,
        valid: this.currentInvalidReasons.length === 0,
      });
      this.sectorStartSessionTime = this.sessionTimeSeconds;
      this.sectorIndex = target.sectorIndex + 1;
      this.nextTargetIndex += 1;

      if (this.nextTargetIndex === this.targets.length) {
        this.completeLap(sample);
        lapDistance = 0;
        break;
      }
    }
  }

  private completeLap(sample: RaceVehicleSample): void {
    const lapTimeSeconds =
      this.sessionTimeSeconds - this.lapStartSessionTime;
    const sectors = [...this.currentSectorTimes];
    const valid =
      this.currentInvalidReasons.length === 0 &&
      sectors.length === this.targets.length;
    const invalidReasons = [...this.currentInvalidReasons];
    if (!valid && invalidReasons.length === 0) {
      invalidReasons.push("incomplete");
    }
    const lap: LapSummary = {
      schemaVersion: LAP_SCHEMA_VERSION,
      lapNumber: this.lapNumber,
      trackId: this.track.id,
      trackRevision: this.track.revision,
      carId: this.carId,
      setupHash: this.setupHash,
      lapTimeSeconds,
      sectors,
      valid,
      invalidReasons,
      topSpeedMs: this.topSpeedMs,
      finishTick: sample.tick,
    };
    this.completedLaps.push(lap);
    if (valid && (this.bestLapTimeSeconds === null ||
      lapTimeSeconds < this.bestLapTimeSeconds)) {
      this.bestLapTimeSeconds = lapTimeSeconds;
      this.bestLapNumber = this.lapNumber;
    }

    this.lapNumber += 1;
    if (
      this.rules.lapLimit !== null &&
      this.completedLaps.length >= this.rules.lapLimit
    ) {
      this.finish();
      return;
    }

    this.lapStartSessionTime = this.sessionTimeSeconds;
    this.sectorStartSessionTime = this.sessionTimeSeconds;
    this.lapStartCumulativeS = this.cumulativeS;
    this.nextTargetIndex = 0;
    this.sectorIndex = 1;
    this.currentSectorTimes = [];
    this.currentInvalidReasons = [];
    this.topSpeedMs = 0;
    this.offTrackSeconds = 0;
    this.wrongWaySeconds = 0;
    this.pitSpeedingSeconds = 0;
  }

  private addReason(reason: LapInvalidReason): void {
    if (!this.currentInvalidReasons.includes(reason)) {
      this.currentInvalidReasons.push(reason);
    }
  }
}

function buildSectorTargets(
  track: TrackDefinition,
  lengthM: number,
): SectorTarget[] {
  const gateById = new Map(track.gates.map((gate) => [gate.id, gate]));
  const targets: SectorTarget[] = [];
  let previous = 0;
  for (const sector of track.sectors) {
    const gate = gateById.get(sector.endGateId);
    if (!gate) {
      throw new Error(
        `raceSession: sector ${sector.index} end gate is missing.`,
      );
    }
    let target = gate.sM;
    if (target <= previous + EPSILON) {
      target += track.closed ? lengthM : 0;
    }
    targets.push({ sectorIndex: sector.index, sM: target });
    previous = target;
  }
  return targets;
}

export function wheelsOnTrack(
  wheels: readonly RaceWheelSample[],
): boolean {
  if (wheels.length !== 4) {
    return false;
  }
  return wheels.every(isWheelOnTrack);
}

function isWheelOnTrack(wheel: RaceWheelSample): boolean {
  return (
    wheel.contact &&
    (wheel.surface === "asphalt" ||
      wheel.surface === "wetAsphalt" ||
      wheel.surface === "kerb" ||
      wheel.surface === "concrete")
  );
}

export function isPointInPitLane(
  pitLane: TrackPitLane,
  sM: number,
  lateralM: number,
): boolean {
  const inRange =
    pitLane.entrySM <= pitLane.exitSM
      ? sM >= pitLane.entrySM && sM <= pitLane.exitSM
      : sM >= pitLane.entrySM || sM <= pitLane.exitSM;
  if (!inRange) {
    return false;
  }
  const centerOffsetM =
    pitLane.side === "left" ? pitLane.offsetM : -pitLane.offsetM;
  return Math.abs(lateralM - centerOffsetM) <= pitLane.widthM * 0.5;
}
