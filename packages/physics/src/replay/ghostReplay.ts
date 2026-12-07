import {
  createGhostPoseTrack,
  GHOST_POSE_SAMPLE_HZ,
  hashVehicleDeterministicState,
  sanitizeInputFrame,
  SIM_REPLAY_VERSION,
  SIM_TICK_HZ,
  validateCarSetup,
  type GhostPoseTrack,
  type SimReplayRecording,
  type SimReplayResult,
  type TrackDefinition,
} from "@auto-life/shared";

import { RapierVehicleSimulation } from "../sim/RapierVehicleSimulation";
import { validateRecording } from "./replayRecording";

export interface GhostPoseBuildResult {
  readonly poseTrack: GhostPoseTrack;
  readonly replay: SimReplayResult;
}

export interface GhostReplayOptions {
  /** Must match the spawn used when the input trace was recorded. */
  readonly spawn?: {
    readonly positionM: readonly [number, number, number];
    readonly yawRad: number;
  };
}

/**
 * Re-simulates the stored input trace once and records only the requested lap
 * window into a fixed-rate pose track. The live simulation is never forked; the
 * ghost display only reads this artifact afterward.
 */
export function buildGhostPoseTrack(
  recording: SimReplayRecording,
  track: TrackDefinition,
  startTick: number,
  finishTick: number,
  lapTimeSeconds: number,
  options: GhostReplayOptions = {},
): GhostPoseBuildResult {
  validateRecording(recording);
  if (!Number.isInteger(startTick) || !Number.isInteger(finishTick)) {
    throw new Error("Ghost lap ticks must be integers.");
  }
  if (startTick < 0 || finishTick <= startTick) {
    throw new Error("Ghost lap tick range is invalid.");
  }
  if (finishTick > recording.frames.length) {
    throw new Error(
      `Ghost finish tick ${finishTick} is past the recording end ${recording.frames.length}.`,
    );
  }
  if (!(lapTimeSeconds > 0)) {
    throw new Error("Ghost lap time must be positive.");
  }

  const setup = validateCarSetup(recording.car, recording.setup);
  const simulation = new RapierVehicleSimulation(
    recording.car,
    setup,
    undefined,
    options.spawn ? { track, spawn: options.spawn } : { track },
  );
  try {
    const initialState = simulation.getDeterministicState();
    const initialStateMatched =
      hashVehicleDeterministicState(initialState) ===
      recording.initialStateHash;
    if (!initialStateMatched) {
      throw new Error("Ghost initial state hash does not match this build.");
    }

    const sampleEveryTicks = Math.max(
      1,
      Math.round(SIM_TICK_HZ / GHOST_POSE_SAMPLE_HZ),
    );
    const capacity =
      Math.ceil((finishTick - startTick) / sampleEveryTicks) + 2;
    const poseTrack = createGhostPoseTrack(capacity, GHOST_POSE_SAMPLE_HZ);
    const columns = poseTrack.columns;
    const lapTickSpan = finishTick - startTick;

    for (const frame of recording.frames) {
      simulation.setInput(
        sanitizeInputFrame(frame.input, frame.input.sequence),
      );
      simulation.step();
      if (
        frame.tick < startTick ||
        frame.tick > finishTick ||
        (frame.tick !== startTick &&
          frame.tick !== finishTick &&
          (frame.tick - startTick) % sampleEveryTicks !== 0)
      ) {
        continue;
      }

      const state = simulation.getDeterministicState();
      const index = poseTrack.sampleCount;
      if (index >= poseTrack.capacity) {
        throw new Error("Ghost pose track capacity was underestimated.");
      }
      columns.tick[index] = frame.tick;
      columns.tSeconds[index] =
        lapTickSpan > 0
          ? ((frame.tick - startTick) / lapTickSpan) * lapTimeSeconds
          : 0;
      columns.positionX[index] = state.position[0];
      columns.positionY[index] = state.position[1];
      columns.positionZ[index] = state.position[2];
      columns.quaternionX[index] = state.rotation[0];
      columns.quaternionY[index] = state.rotation[1];
      columns.quaternionZ[index] = state.rotation[2];
      columns.quaternionW[index] = state.rotation[3];
      columns.speedMs[index] = Math.sqrt(
        state.linearVelocity[0] * state.linearVelocity[0] +
          state.linearVelocity[1] * state.linearVelocity[1] +
          state.linearVelocity[2] * state.linearVelocity[2],
      );
      columns.gear[index] = state.gear;
      poseTrack.sampleCount += 1;
    }

    if (poseTrack.sampleCount === 0) {
      throw new Error("Ghost lap has no pose samples.");
    }
    poseTrack.durationSeconds =
      columns.tSeconds[poseTrack.sampleCount - 1] ?? lapTimeSeconds;
    // Keep the sampled duration exact even when the final capture is the
    // finish tick and floating-point scaling leaves a tiny remainder.
    columns.tSeconds[poseTrack.sampleCount - 1] = lapTimeSeconds;
    poseTrack.durationSeconds = lapTimeSeconds;

    const finalState = simulation.getDeterministicState();
    const finalHash = hashVehicleDeterministicState(finalState);
    const finalStateMatched = finalHash === recording.finalHash;
    const result: SimReplayResult = {
      v: SIM_REPLAY_VERSION,
      initialStateMatched,
      finalStateMatched,
      frameCount: recording.frames.length,
      finalHash,
      expectedFinalHash: recording.finalHash,
      finalStateJson: JSON.stringify(finalState),
    };
    if (!finalStateMatched) {
      throw new Error("Ghost final state hash does not match this build.");
    }
    return { poseTrack, replay: result };
  } finally {
    simulation.dispose();
  }
}
