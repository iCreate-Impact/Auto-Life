import {
  copySimVehicleState,
  copyTimedSimSnapshot,
  createTimedSimSnapshot,
  interpolateSimVehicleState,
  RENDER_STATE_HZ,
  SimRenderStateReader,
  type TimedSimSnapshot,
} from "@auto-life/shared";

import type {
  CarRenderState,
  CarRenderStateSource,
  CarStateTiming,
} from "./types";

const INTERPOLATION_DELAY_MS = 1000 / RENDER_STATE_HZ;

export interface SimSnapshotInbox {
  /** Copies the newest available snapshot into `out`. */
  poll(out: TimedSimSnapshot): boolean;
}

export interface PushableSimSnapshotInbox extends SimSnapshotInbox {
  push(snapshot: TimedSimSnapshot): void;
}

export class SharedSimStateInbox implements SimSnapshotInbox {
  private readonly reader: SimRenderStateReader;

  constructor(buffer: SharedArrayBuffer) {
    this.reader = new SimRenderStateReader(buffer);
  }

  poll(out: TimedSimSnapshot): boolean {
    return this.reader.read(out);
  }
}

export class MessageSimStateInbox implements PushableSimSnapshotInbox {
  private readonly pending = createTimedSimSnapshot();
  private hasPending = false;

  push(snapshot: TimedSimSnapshot): void {
    copyTimedSimSnapshot(this.pending, snapshot);
    this.hasPending = true;
  }

  poll(out: TimedSimSnapshot): boolean {
    if (!this.hasPending) {
      return false;
    }
    copyTimedSimSnapshot(out, this.pending);
    this.hasPending = false;
    return true;
  }
}

/**
 * Turns a 60 Hz snapshot stream into a per-frame pose. The renderer displays
 * one publication interval behind the newest snapshot, interpolating between
 * the two most recent states so display rate and simulation rate can differ.
 */
export class InterpolatedSimStateSource implements CarRenderStateSource {
  private readonly previous = createTimedSimSnapshot();
  private readonly latest = createTimedSimSnapshot();
  private readonly incoming = createTimedSimSnapshot();
  private readonly timing: CarStateTiming = {
    latestStateAgeMs: 0,
    displayedStateAgeMs: 0,
  };

  private hasPrevious = false;
  private hasLatest = false;

  constructor(
    private readonly inbox: SimSnapshotInbox,
    private readonly nowEpochMs: () => number = defaultNowEpochMs,
  ) {}

  sample(
    _elapsedSeconds: number,
    out: CarRenderState,
  ): CarStateTiming | null {
    this.pollInbox();

    if (!this.hasLatest) {
      return null;
    }

    const nowMs = this.nowEpochMs();
    const latestAgeMs = Math.max(
      0,
      nowMs - this.latest.publishedAtEpochMs,
    );

    if (!this.hasPrevious) {
      copySimVehicleState(out, this.latest);
      out.simTimeSeconds = this.latest.simTimeSeconds;
      this.timing.latestStateAgeMs = latestAgeMs;
      this.timing.displayedStateAgeMs = latestAgeMs;
      return this.timing;
    }

    const previousMs = this.previous.publishedAtEpochMs;
    const latestMs = this.latest.publishedAtEpochMs;
    const spanMs = latestMs - previousMs;
    const targetMs = nowMs - INTERPOLATION_DELAY_MS;

    let alpha = 1;
    let displayedAtMs = latestMs;
    if (spanMs > 0) {
      alpha = Math.min(1, Math.max(0, (targetMs - previousMs) / spanMs));
      displayedAtMs = previousMs + alpha * spanMs;
    }

    interpolateSimVehicleState(
      this.previous,
      this.latest,
      alpha,
      out,
    );
    out.simTimeSeconds =
      this.previous.simTimeSeconds +
      (this.latest.simTimeSeconds - this.previous.simTimeSeconds) * alpha;

    this.timing.latestStateAgeMs = latestAgeMs;
    this.timing.displayedStateAgeMs = Math.max(0, nowMs - displayedAtMs);
    return this.timing;
  }

  private pollInbox(): void {
    if (!this.inbox.poll(this.incoming)) {
      return;
    }
    if (this.hasLatest && this.incoming.tick === this.latest.tick) {
      return;
    }

    if (this.hasLatest) {
      if (this.incoming.tick > this.latest.tick) {
        copyTimedSimSnapshot(this.previous, this.latest);
        this.hasPrevious = true;
      } else {
        // Simulation restart or reordered snapshot: drop interpolation history.
        this.hasPrevious = false;
      }
    }

    copyTimedSimSnapshot(this.latest, this.incoming);
    this.hasLatest = true;
  }
}

function defaultNowEpochMs(): number {
  return performance.timeOrigin + performance.now();
}
