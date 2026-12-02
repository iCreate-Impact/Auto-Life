import type { SimSnapshot } from "@auto-life/shared";

/** Deterministic simulation stepped only at the canonical fixed rate. */
export interface Simulation {
  readonly tick: number;
  readonly simTimeSeconds: number;
  step(): void;
  writeSnapshot(out: SimSnapshot): void;
}

export interface SimulationRunnerOptions {
  simulation: Simulation;
  /** Publish a render snapshot every N ticks. */
  publishEveryTicks: number;
  /** Called synchronously with a reusable buffer that is valid for the call. */
  onPublish: (snapshot: SimSnapshot) => void;
  /** Maximum wall-clock lag simulated in one advance call. */
  maxCatchUpSeconds?: number;
}

export interface StepReport {
  steps: number;
  /** Seconds discarded because a single advance exceeded the catch-up cap. */
  droppedSeconds: number;
}
