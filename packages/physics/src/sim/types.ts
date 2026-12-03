import type {
  SimSnapshot,
  SimTelemetry,
  VehicleDeterministicState,
} from "@auto-life/shared";

/** Deterministic simulation stepped only at the canonical fixed rate. */
export interface Simulation {
  readonly tick: number;
  readonly simTimeSeconds: number;
  step(): void;
  writeSnapshot(out: SimSnapshot): void;
  /** Optional low-rate diagnostics; never read by the simulation. */
  writeTelemetry?: (out: SimTelemetry) => void;
  /** Optional full-state export for replay recording and verification. */
  getDeterministicState?: () => VehicleDeterministicState;
}

export interface SimulationRunnerOptions {
  simulation: Simulation;
  /** Publish a render snapshot every N ticks. */
  publishEveryTicks: number;
  /** Called synchronously with a reusable buffer that is valid for the call. */
  onPublish: (snapshot: SimSnapshot) => void;
  /** Maximum wall-clock lag simulated in one advance call. */
  maxCatchUpSeconds?: number;
  /** Optional diagnostic clock. Never used by the simulation itself. */
  nowMs?: () => number;
  /** Called after each fixed step, for replay recording and diagnostics. */
  onStep?: (tick: number) => void;
}

export interface StepReport {
  steps: number;
  /** Worst single physics step in this advance, in milliseconds. */
  stepMsMax: number;
  /** Seconds discarded because a single advance exceeded the catch-up cap. */
  droppedSeconds: number;
}
