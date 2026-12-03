import {
  createSimSnapshot,
  SIM_DT_SECONDS,
  type SimSnapshot,
} from "@auto-life/shared";

import type {
  SimulationRunnerOptions,
  StepReport,
} from "./types";

const STEP_EPSILON_SECONDS = 1e-9;
const DEFAULT_MAX_CATCH_UP_SECONDS = 0.25;

/**
 * Wall-clock-fed fixed-step accumulator. The simulation only ever advances in
 * canonical SIM_DT_SECONDS increments, so input playback and ghosts can be
 * re-run tick-for-tick regardless of frame rate.
 */
export class SimulationRunner {
  droppedSeconds = 0;

  private readonly simulation: SimulationRunnerOptions["simulation"];
  private readonly publishEveryTicks: number;
  private readonly onPublish: SimulationRunnerOptions["onPublish"];
  private readonly maxCatchUpSeconds: number;
  private readonly maxStepsPerAdvance: number;
  private readonly nowMs: (() => number) | undefined;
  private readonly onStep: ((tick: number) => void) | undefined;
  private readonly snapshot: SimSnapshot = createSimSnapshot();
  private readonly report: StepReport = {
    steps: 0,
    stepMsMax: 0,
    droppedSeconds: 0,
  };

  private accumulatorSeconds = 0;
  private lastNowSeconds: number | null = null;

  constructor(options: SimulationRunnerOptions) {
    if (
      !Number.isInteger(options.publishEveryTicks) ||
      options.publishEveryTicks < 1
    ) {
      throw new Error("publishEveryTicks must be a positive integer.");
    }

    const maxCatchUpSeconds =
      options.maxCatchUpSeconds ?? DEFAULT_MAX_CATCH_UP_SECONDS;
    if (!Number.isFinite(maxCatchUpSeconds) || maxCatchUpSeconds <= 0) {
      throw new Error("maxCatchUpSeconds must be a positive number.");
    }

    this.simulation = options.simulation;
    this.publishEveryTicks = options.publishEveryTicks;
    this.onPublish = options.onPublish;
    this.maxCatchUpSeconds = maxCatchUpSeconds;
    this.maxStepsPerAdvance = Math.max(
      1,
      Math.floor(maxCatchUpSeconds / SIM_DT_SECONDS),
    );
    this.nowMs = options.nowMs;
    this.onStep = options.onStep;
  }

  /**
   * Advances the simulation to `nowSeconds`. The first call only establishes
   * the time baseline. Returns a reusable report valid until the next call.
   */
  advance(nowSeconds: number): StepReport {
    this.report.steps = 0;
    this.report.stepMsMax = 0;
    this.report.droppedSeconds = 0;

    if (!Number.isFinite(nowSeconds)) {
      return this.report;
    }

    if (this.lastNowSeconds === null) {
      this.lastNowSeconds = nowSeconds;
      return this.report;
    }

    const deltaSeconds = nowSeconds - this.lastNowSeconds;
    this.lastNowSeconds = nowSeconds;
    if (deltaSeconds <= 0) {
      return this.report;
    }

    let acceptedSeconds = deltaSeconds;
    if (acceptedSeconds > this.maxCatchUpSeconds) {
      const dropped = acceptedSeconds - this.maxCatchUpSeconds;
      acceptedSeconds = this.maxCatchUpSeconds;
      this.droppedSeconds += dropped;
      this.report.droppedSeconds = dropped;
    }

    this.accumulatorSeconds += acceptedSeconds;

    let steps = 0;
    while (
      steps < this.maxStepsPerAdvance &&
      this.accumulatorSeconds + STEP_EPSILON_SECONDS >= SIM_DT_SECONDS
    ) {
      const stepStartMs = this.nowMs?.() ?? 0;
      this.simulation.step();
      if (this.nowMs) {
        this.report.stepMsMax = Math.max(
          this.report.stepMsMax,
          this.nowMs() - stepStartMs,
        );
      }
      this.accumulatorSeconds -= SIM_DT_SECONDS;
      steps += 1;
      this.onStep?.(this.simulation.tick);

      if (this.simulation.tick % this.publishEveryTicks === 0) {
        this.simulation.writeSnapshot(this.snapshot);
        this.onPublish(this.snapshot);
      }
    }

    if (this.accumulatorSeconds < 0) {
      this.accumulatorSeconds = 0;
    }

    this.report.steps = steps;
    return this.report;
  }
}
