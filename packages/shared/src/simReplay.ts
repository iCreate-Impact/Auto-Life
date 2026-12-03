/**
 * Replay data is an input trace, not a position recording. Playback rebuilds
 * the same simulation from tick 0 and feeds one effective InputFrame per tick,
 * so a deterministic simulation can reproduce the run exactly.
 */

import type { CarDefinition } from "./carDefinition";
import type { CarSetup } from "./carSetup";
import { INPUT_QUANTIZATION, type GearboxMode, type InputFrame } from "./input";

export const SIM_REPLAY_VERSION = 3;
export const SIM_REPLAY_HASH_ALGORITHM = "fnv1a64-json-v1";

export interface VehicleWheelDeterministicState {
  spinRad: number;
  angularVelocityRadS: number;
  steerRad: number;
  compressionM: number;
  slipRatio: number;
  slipAngleRad: number;
  normalLoadN: number;
  longitudinalForceN: number;
  lateralForceN: number;
  frictionUsage: number;
  contact: boolean;
  hadContact: boolean;
  surfaceTempC: number;
  coreTempC: number;
  pressureKPa: number;
  wear01: number;
}

export interface VehicleDeterministicState {
  tick: number;
  simTimeSeconds: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  linearVelocity: [number, number, number];
  angularVelocity: [number, number, number];
  gear: number;
  gearboxMode: GearboxMode;
  pendingShift: number;
  shiftTimerSeconds: number;
  autoReverseHoldSeconds: number;
  reverseExitArmed: boolean;
  engineRpm: number;
  engineTorqueNm: number;
  driveTorquePerWheelNm: number;
  wheels: VehicleWheelDeterministicState[];
}

export interface SimReplayFrame {
  /** Tick produced by this input, starting at 1. */
  tick: number;
  input: InputFrame;
}

export interface SimReplayRecording {
  v: typeof SIM_REPLAY_VERSION;
  simTickHz: number;
  inputQuantization: typeof INPUT_QUANTIZATION;
  car: CarDefinition;
  /** The effective setup used by the run, including compound and aero. */
  setup: CarSetup;
  hashAlgorithm: typeof SIM_REPLAY_HASH_ALGORITHM;
  initialState: VehicleDeterministicState;
  initialStateHash: string;
  frames: SimReplayFrame[];
  finalState: VehicleDeterministicState;
  finalHash: string;
}

export interface SimReplayResult {
  v: typeof SIM_REPLAY_VERSION;
  initialStateMatched: boolean;
  finalStateMatched: boolean;
  frameCount: number;
  finalHash: string;
  expectedFinalHash: string;
  /** Kept for byte-for-byte comparison in tests and diagnostics. */
  finalStateJson: string;
}

/**
 * Stable JSON + FNV-1a 64-bit hash. JSON.stringify is deterministic for the
 * numeric fields above on one JS engine; the raw JSON is also retained in the
 * replay result so tests can compare it directly.
 */
export function hashVehicleDeterministicState(
  state: VehicleDeterministicState,
): string {
  const json = JSON.stringify(state);
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < json.length; index += 1) {
    hash ^= BigInt(json.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}
