import {
  hashVehicleDeterministicState,
  INPUT_QUANTIZATION,
  SIM_REPLAY_HASH_ALGORITHM,
  SIM_REPLAY_VERSION,
  SIM_TICK_HZ,
  validateCarSetup,
  type CarDefinition,
  type CarSetup,
  type InputFrame,
  type SimReplayFrame,
  type SimReplayRecording,
  type VehicleDeterministicState,
} from "@auto-life/shared";

import type { Simulation } from "../sim/types";

interface ReplaySimulation extends Simulation {
  getDeterministicState: () => VehicleDeterministicState;
}

/**
 * Captures one effective input frame per fixed tick, starting from tick 0.
 * The worker resets the car before starting a recording so the recorded
 * initial state can be rebuilt exactly by a fresh simulation.
 */
export class InputRecorder {
  private car: CarDefinition | null = null;
  private setup: CarSetup | null = null;
  private initialState: VehicleDeterministicState | null = null;
  private initialStateHash = "";
  private frames: SimReplayFrame[] = [];

  get frameCount(): number {
    return this.frames.length;
  }

  start(
    simulation: ReplaySimulation,
    car: CarDefinition,
    setup: CarSetup,
  ): void {
    if (simulation.tick !== 0) {
      throw new Error("A recording must start at simulation tick 0.");
    }
    this.car = car;
    this.setup = validateCarSetup(car, setup);
    this.initialState = simulation.getDeterministicState();
    this.initialStateHash = hashVehicleDeterministicState(
      this.initialState,
    );
    this.frames = [];
  }

  record(tick: number, input: InputFrame): void {
    if (!this.initialState) {
      return;
    }
    const expectedTick = (this.frames.at(-1)?.tick ?? 0) + 1;
    if (tick !== expectedTick) {
      throw new Error(
        `Recording tick mismatch: expected ${expectedTick}, got ${tick}.`,
      );
    }
    this.frames.push({
      tick,
      input: { ...input },
    });
  }

  /**
   * Returns the recording up to the current tick without stopping it. The
   * worker uses this at a lap boundary so the ghost's final hash is the state
   * at that boundary, not at the end of the whole session.
   */
  snapshot(simulation: ReplaySimulation): SimReplayRecording {
    if (!this.initialState || !this.car || !this.setup) {
      throw new Error("Recording was not started.");
    }
    const finalState = simulation.getDeterministicState();
    return {
      v: SIM_REPLAY_VERSION,
      simTickHz: SIM_TICK_HZ,
      inputQuantization: INPUT_QUANTIZATION,
      car: this.car,
      setup: this.setup,
      hashAlgorithm: SIM_REPLAY_HASH_ALGORITHM,
      initialState: this.initialState,
      initialStateHash: this.initialStateHash,
      frames: [...this.frames],
      finalState,
      finalHash: hashVehicleDeterministicState(finalState),
    };
  }

  finish(simulation: ReplaySimulation): SimReplayRecording {
    const recording = this.snapshot(simulation);
    this.car = null;
    this.setup = null;
    this.initialState = null;
    this.frames = [];
    return recording;
  }
}
