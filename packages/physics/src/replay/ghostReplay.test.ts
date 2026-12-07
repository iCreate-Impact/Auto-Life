import {
  createDefaultSetup,
  createPitBoxSpawn,
  decodeGhostBinary,
  decodeGhostJson,
  encodeGhostBinary,
  encodeGhostJson,
  GHOST_SCHEMA_VERSION,
  hashCarSetup,
  hashTrackDefinition,
  LAP_SCHEMA_VERSION,
  PROTOTYPE_CAR_DEFINITION,
  sanitizeInputFrame,
  SOLARIA_GP,
  validateGhostDefinition,
  type GhostDefinition,
  type LapSummary,
} from "@auto-life/shared";
import { beforeAll, describe, expect, it } from "vitest";

import { buildGhostPoseTrack } from "./ghostReplay";
import { InputRecorder } from "./InputRecorder";
import { RapierVehicleSimulation } from "../sim/RapierVehicleSimulation";

const SETUP = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
const PIT_SPAWN = createPitBoxSpawn(SOLARIA_GP);
const TRACK_HASH = hashTrackDefinition(SOLARIA_GP);
const FINISH_TICK = 240;
const START_TICK = 120;
const LAP_TIME_SECONDS = 2;

describe("ghost replay and persistence", () => {
  beforeAll(async () => {
    await import("../sim/RapierVehicleSimulation").then((module) =>
      module.initVehiclePhysics(),
    );
  }, 30_000);

  it("rebuilds the same pose track from stored JSON and binary ghosts", () => {
    const ghost = buildGhostFixture();
    validateGhostDefinition(ghost, { track: SOLARIA_GP });

    const fromJson = decodeGhostJson(encodeGhostJson(ghost), {
      track: SOLARIA_GP,
    });
    const fromBinary = decodeGhostBinary(encodeGhostBinary(ghost), {
      track: SOLARIA_GP,
    });

    const first = buildGhostPoseTrack(
      fromJson.recording,
      SOLARIA_GP,
      fromJson.lap.startTick,
      fromJson.lap.finishTick ?? 0,
      fromJson.lap.lapTimeSeconds ?? 0,
      { spawn: PIT_SPAWN },
    );
    const second = buildGhostPoseTrack(
      fromBinary.recording,
      SOLARIA_GP,
      fromBinary.lap.startTick,
      fromBinary.lap.finishTick ?? 0,
      fromBinary.lap.lapTimeSeconds ?? 0,
      { spawn: PIT_SPAWN },
    );

    expect(first.replay.initialStateMatched).toBe(true);
    expect(first.replay.finalStateMatched).toBe(true);
    expect(first.replay.finalHash).toBe(ghost.recording.finalHash);
    expect(second.replay.finalStateJson).toBe(first.replay.finalStateJson);
    expect(second.poseTrack.sampleCount).toBe(first.poseTrack.sampleCount);
    expect(second.poseTrack.durationSeconds).toBeCloseTo(
      LAP_TIME_SECONDS,
      6,
    );
    expect(first.poseTrack.columns.tSeconds[0]).toBe(0);
    expect(
      first.poseTrack.columns.tSeconds[first.poseTrack.sampleCount - 1],
    ).toBeCloseTo(LAP_TIME_SECONDS, 6);
  });

  it("rejects corrupted, truncated, wrong-version and wrong-track ghosts", () => {
    const ghost = buildGhostFixture();
    expect(() => decodeGhostJson("{not json")).toThrow(/invalid/i);

    const bytes = encodeGhostBinary(ghost);
    expect(() => decodeGhostBinary(bytes.subarray(0, 8))).toThrow(
      /truncated/i,
    );

    const wrongSchema = bytes.slice();
    new DataView(
      wrongSchema.buffer,
      wrongSchema.byteOffset,
      wrongSchema.byteLength,
    ).setUint16(4, 1, true);
    expect(() => decodeGhostBinary(wrongSchema)).toThrow(/schema v1/i);

    const wrongTrack = {
      ...ghost,
      trackHash: "0000000000000000",
    };
    expect(() =>
      validateGhostDefinition(wrongTrack, { track: SOLARIA_GP }),
    ).toThrow(/different track/i);

    const oldGhost = { ...ghost, schemaVersion: 1 };
    expect(() => validateGhostDefinition(oldGhost)).toThrow(/schema v1/i);
  });

  it("rejects an edited input trace when rebuilding the pose track", () => {
    const ghost = buildGhostFixture();
    const edited: GhostDefinition = {
      ...ghost,
      recording: {
        ...ghost.recording,
        frames: ghost.recording.frames.map((frame, index) =>
          index === 10
            ? { ...frame, input: { ...frame.input, throttle: 1 } }
            : frame,
        ),
      },
    };

    // Structural validation passes: the hash is what catches the edit.
    validateGhostDefinition(edited, { track: SOLARIA_GP });
    expect(() =>
      buildGhostPoseTrack(
        edited.recording,
        SOLARIA_GP,
        edited.lap.startTick,
        edited.lap.finishTick ?? 0,
        edited.lap.lapTimeSeconds ?? 0,
        { spawn: PIT_SPAWN },
      ),
    ).toThrow(/final state hash does not match/i);
  });
});

function buildGhostFixture(): GhostDefinition {
  const simulation = new RapierVehicleSimulation(
    PROTOTYPE_CAR_DEFINITION,
    SETUP,
    undefined,
    { track: SOLARIA_GP, spawn: PIT_SPAWN },
  );
  try {
    const recorder = new InputRecorder();
    recorder.start(simulation, PROTOTYPE_CAR_DEFINITION, SETUP);
    for (let tick = 1; tick <= FINISH_TICK; tick += 1) {
      const input = sanitizeInputFrame(
        {
          throttle: tick < 200 ? 0.35 : 0,
          brake: tick >= 200 ? 0.2 : 0,
          steer: tick > 40 && tick < 180 ? 0.05 : 0,
        },
        tick,
      );
      simulation.setInput(input);
      simulation.step();
      recorder.record(simulation.tick, input);
    }
    const recording = recorder.finish(simulation);
    const lap: LapSummary = {
      schemaVersion: LAP_SCHEMA_VERSION,
      lapNumber: 2,
      trackId: SOLARIA_GP.id,
      trackRevision: SOLARIA_GP.revision,
      carId: PROTOTYPE_CAR_DEFINITION.id,
      setupHash: hashCarSetup(SETUP),
      lapTimeSeconds: LAP_TIME_SECONDS,
      sectors: [
        { index: 1, timeSeconds: 0.6, valid: true },
        { index: 2, timeSeconds: 0.7, valid: true },
        { index: 3, timeSeconds: 0.7, valid: true },
      ],
      valid: true,
      invalidReasons: [],
      topSpeedMs: 25,
      startTick: START_TICK,
      finishTick: FINISH_TICK,
    };
    return {
      schemaVersion: GHOST_SCHEMA_VERSION,
      id: "ghost-test-001",
      trackId: SOLARIA_GP.id,
      trackRevision: SOLARIA_GP.revision,
      trackHash: TRACK_HASH,
      carId: PROTOTYPE_CAR_DEFINITION.id,
      setupHash: hashCarSetup(SETUP),
      lap,
      recording,
    };
  } finally {
    simulation.dispose();
  }
}
