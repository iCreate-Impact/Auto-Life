import type { CarSetup } from "./carSetup";
import type { GhostDefinition, GhostPoseTrack } from "./ghost";
import type { InputFrame } from "./input";
import type { SessionSnapshot } from "./session";
import type { SimReplayRecording, SimReplayResult } from "./simReplay";
import type { TimedSimSnapshot } from "./simState";
import type { SimTelemetry } from "./simTelemetry";

export const SIM_PROTOCOL_VERSION = 3;

export type SimStateChannel = "shared" | "message";

export interface SimReadyInfo {
  channel: SimStateChannel;
  simTickHz: number;
  renderStateHz: number;
  stepSeconds: number;
}

export interface SimStats {
  tick: number;
  simTimeSeconds: number;
  /** Measured simulation ticks per wall-clock second. */
  stepHz: number;
  /** Measured render-state publications per wall-clock second. */
  publishHz: number;
  /** Mean wall-clock time spent advancing simulation steps. */
  stepMsAvg: number;
  /** Worst single physics step in the latest stats window. */
  stepMsMax: number;
  /** Worst single advance call in the latest stats window. */
  stepBatchMsMax: number;
  /** Cumulative wall-clock time dropped by the catch-up cap. */
  droppedSeconds: number;
  channel: SimStateChannel;
}

export interface SimInitMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/init";
  stateBuffer: SharedArrayBuffer | null;
}

export interface SimDisposeMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/dispose";
}

export interface SimInputMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/input";
  input: InputFrame;
}

export interface SimRecordStartMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/record-start";
}

export interface SimRecordStopMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/record-stop";
}

export interface SimReplayRequestMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/replay";
  recording: SimReplayRecording;
}

export interface SimGhostLoadMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/ghost-load";
  ghost: GhostDefinition;
}

export interface SimSessionStartMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/session-start";
  /** Optional garage setup; the worker validates it before rebuilding. */
  setup?: CarSetup;
}

export interface SimPauseMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/pause";
}

export interface SimResumeMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/resume";
}

export interface SimRestartMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/restart";
}

export interface SimSessionFinishMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/session-finish";
}

export type MainToSimMessage =
  | SimInitMessage
  | SimDisposeMessage
  | SimInputMessage
  | SimRecordStartMessage
  | SimRecordStopMessage
  | SimReplayRequestMessage
  | SimGhostLoadMessage
  | SimSessionStartMessage
  | SimPauseMessage
  | SimResumeMessage
  | SimRestartMessage
  | SimSessionFinishMessage;

export interface SimReadyMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/ready";
  info: SimReadyInfo;
}

export interface SimStatsMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/stats";
  stats: SimStats;
}

export interface SimRenderStateMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/render-state";
  snapshot: TimedSimSnapshot;
}

export interface SimTelemetryMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/telemetry";
  telemetry: SimTelemetry;
}

export interface SimSessionMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/session";
  session: SessionSnapshot;
}

export interface SimRecordingStartedMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/recording-started";
}

export interface SimRecordingMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/recording";
  recording: SimReplayRecording;
}

export interface SimReplayResultMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/replay-result";
  result: SimReplayResult;
}

export interface SimGhostCandidateMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/ghost-candidate";
  ghost: GhostDefinition;
}

export interface SimGhostPoseMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/ghost-pose";
  ghostId: string;
  poseTrack: GhostPoseTrack;
  replay: SimReplayResult;
}

export interface SimErrorMessage {
  v: typeof SIM_PROTOCOL_VERSION;
  type: "sim/error";
  message: string;
  fatal: boolean;
}

export type SimToMainMessage =
  | SimReadyMessage
  | SimStatsMessage
  | SimRenderStateMessage
  | SimTelemetryMessage
  | SimSessionMessage
  | SimRecordingStartedMessage
  | SimRecordingMessage
  | SimReplayResultMessage
  | SimGhostCandidateMessage
  | SimGhostPoseMessage
  | SimErrorMessage;

/**
 * Minimal worker-global contract. Kept local so the simulation package does
 * not depend on DOM or WebWorker libraries.
 */
export interface SimWorkerScope {
  onmessage: ((event: { data: MainToSimMessage }) => void) | null;
  postMessage(message: SimToMainMessage): void;
  performance: {
    now(): number;
    timeOrigin: number;
  };
  setTimeout(handler: () => void, timeout?: number): number;
  clearTimeout(handle: number): void;
  close?: () => void;
}
