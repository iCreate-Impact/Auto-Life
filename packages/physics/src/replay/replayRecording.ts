import {
  CAR_SCHEMA_VERSION,
  hashVehicleDeterministicState,
  INPUT_QUANTIZATION,
  sanitizeInputFrame,
  SIM_REPLAY_HASH_ALGORITHM,
  SIM_REPLAY_VERSION,
  SIM_TICK_HZ,
  validateCarSetup,
  type SimReplayRecording,
  type SimReplayResult,
  type TrackDefinition,
} from "@auto-life/shared";

import { RapierVehicleSimulation } from "../sim/RapierVehicleSimulation";

export interface ReplayOptions {
  /** Must match the spawn used when the input trace was recorded. */
  readonly spawn?: {
    readonly positionM: readonly [number, number, number];
    readonly yawRad: number;
  };
}

/**
 * Rebuilds a run from tick 0 and feeds one recorded input frame per tick.
 * This is the same code path used by the worker and by Vitest.
 */
export function replayRecording(
  recording: SimReplayRecording,
  track?: TrackDefinition,
  options: ReplayOptions = {},
): SimReplayResult {
  validateRecording(recording);

  const setup = validateCarSetup(recording.car, recording.setup);
  const simulation = new RapierVehicleSimulation(
    recording.car,
    setup,
    undefined,
    track
      ? options.spawn
        ? { track, spawn: options.spawn }
        : { track }
      : undefined,
  );
  try {
    const initialState = simulation.getDeterministicState();
    const initialStateMatched =
      hashVehicleDeterministicState(initialState) ===
      recording.initialStateHash;

    for (const frame of recording.frames) {
      if (frame.tick !== simulation.tick + 1) {
        throw new Error(
          `Replay frame ${frame.tick} is not the next tick (${simulation.tick + 1}).`,
        );
      }
      simulation.setInput(
        sanitizeInputFrame(frame.input, frame.input.sequence),
      );
      simulation.step();
    }

    const finalState = simulation.getDeterministicState();
    const finalHash = hashVehicleDeterministicState(finalState);
    const finalStateJson = JSON.stringify(finalState);

    return {
      v: SIM_REPLAY_VERSION,
      initialStateMatched,
      finalStateMatched: finalHash === recording.finalHash,
      frameCount: recording.frames.length,
      finalHash,
      expectedFinalHash: recording.finalHash,
      finalStateJson,
    };
  } finally {
    simulation.dispose();
  }
}

export function validateRecording(recording: SimReplayRecording): void {
  if (recording.v !== SIM_REPLAY_VERSION) {
    throw new Error(
      `Unsupported replay version: ${recording.v}. ` +
        `This build writes and reads v${SIM_REPLAY_VERSION}; re-record older inputs instead of migrating them silently.`,
    );
  }
  if (recording.inputQuantization !== INPUT_QUANTIZATION) {
    throw new Error(
      `Unsupported replay input quantization: ${recording.inputQuantization}. Expected ${INPUT_QUANTIZATION}.`,
    );
  }
  if (recording.car?.schemaVersion !== CAR_SCHEMA_VERSION) {
    throw new Error(
      `Replay embeds car schema v${recording.car?.schemaVersion}; this build requires v${CAR_SCHEMA_VERSION}. ` +
        "Car schema v1 recordings are rejected rather than migrated silently; re-record them.",
    );
  }
  if (!recording.setup) {
    throw new Error(
      "Replay is missing the effective car setup. This recording predates setup-aware replays; re-record it.",
    );
  }
  if (recording.simTickHz !== SIM_TICK_HZ) {
    throw new Error(
      `Replay tick rate ${recording.simTickHz} does not match ${SIM_TICK_HZ}.`,
    );
  }
  if (recording.hashAlgorithm !== SIM_REPLAY_HASH_ALGORITHM) {
    throw new Error(
      `Unsupported replay hash algorithm: ${recording.hashAlgorithm}.`,
    );
  }
  if (recording.initialState.tick !== 0) {
    throw new Error(
      `Replay initial tick must be 0, got ${recording.initialState.tick}.`,
    );
  }
  if (!Array.isArray(recording.frames)) {
    throw new Error("Replay frames must be an array.");
  }
  if (recording.finalState.tick !== recording.frames.length) {
    throw new Error(
      `Replay final tick ${recording.finalState.tick} does not match ${recording.frames.length} frames.`,
    );
  }
}
