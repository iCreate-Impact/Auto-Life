/**
 * Ghost persistence codecs. JSON is human-readable; the binary container is a
 * versioned header around the same JSON so the data cannot be mistaken for an
 * arbitrary blob. A storage layer may gzip the binary container.
 */

import { hashCarSetup, type CarSetup } from "./carSetup";
import {
  GHOST_SCHEMA_VERSION,
  type GhostDefinition,
} from "./ghost";
import { LAP_SCHEMA_VERSION } from "./lap";
import {
  SIM_REPLAY_VERSION,
  type SimReplayFrame,
} from "./simReplay";
import { SIM_TICK_HZ } from "./constants";
import { hashTrackDefinition } from "./trackHash";
import type { TrackDefinition } from "./trackDefinition";

declare const TextEncoder: new () => {
  encode(input?: string): Uint8Array;
};
declare const TextDecoder: new () => {
  decode(input?: Uint8Array): string;
};

const MAGIC = "ALGH";
const BINARY_HEADER_BYTES = 12;
const BINARY_FORMAT_VERSION = 1;
const TRACK_HASH_PATTERN = /^[0-9a-f]{16}$/;

export interface GhostValidationOptions {
  readonly track?: TrackDefinition;
}

export function encodeGhostJson(ghost: GhostDefinition): string {
  validateGhostDefinition(ghost);
  return JSON.stringify(ghost);
}

export function decodeGhostJson(
  text: string,
  options: GhostValidationOptions = {},
): GhostDefinition {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Ghost JSON is invalid: ${errorMessage(error)}`);
  }
  return validateGhostDefinition(parsed, options);
}

export function encodeGhostBinary(ghost: GhostDefinition): Uint8Array {
  validateGhostDefinition(ghost);
  const payload = new TextEncoder().encode(JSON.stringify(ghost));
  const bytes = new Uint8Array(BINARY_HEADER_BYTES + payload.byteLength);
  bytes[0] = MAGIC.charCodeAt(0);
  bytes[1] = MAGIC.charCodeAt(1);
  bytes[2] = MAGIC.charCodeAt(2);
  bytes[3] = MAGIC.charCodeAt(3);
  const view = new DataView(bytes.buffer);
  view.setUint16(4, GHOST_SCHEMA_VERSION, true);
  view.setUint16(6, BINARY_FORMAT_VERSION, true);
  view.setUint32(8, payload.byteLength, true);
  bytes.set(payload, BINARY_HEADER_BYTES);
  return bytes;
}

export function decodeGhostBinary(
  bytes: Uint8Array,
  options: GhostValidationOptions = {},
): GhostDefinition {
  if (bytes.byteLength < BINARY_HEADER_BYTES) {
    throw new Error("Ghost binary is truncated.");
  }
  const magic =
    String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  if (magic !== MAGIC) {
    throw new Error("Ghost binary magic does not match.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const schemaVersion = view.getUint16(4, true);
  const formatVersion = view.getUint16(6, true);
  const payloadLength = view.getUint32(8, true);
  if (schemaVersion !== GHOST_SCHEMA_VERSION) {
    throw new Error(
      `Ghost binary schema v${schemaVersion} is unsupported; this build reads v${GHOST_SCHEMA_VERSION}.`,
    );
  }
  if (formatVersion !== BINARY_FORMAT_VERSION) {
    throw new Error(
      `Ghost binary format v${formatVersion} is unsupported; this build reads v${BINARY_FORMAT_VERSION}.`,
    );
  }
  if (payloadLength !== bytes.byteLength - BINARY_HEADER_BYTES) {
    throw new Error("Ghost binary payload length does not match its header.");
  }
  const payload = bytes.subarray(BINARY_HEADER_BYTES);
  return decodeGhostJson(new TextDecoder().decode(payload), options);
}

export function validateGhostDefinition(
  value: unknown,
  options: GhostValidationOptions = {},
): GhostDefinition {
  if (!isRecord(value)) {
    throw new Error("Ghost must be an object.");
  }
  if (value.schemaVersion !== GHOST_SCHEMA_VERSION) {
    throw new Error(
      `Ghost schema v${String(value.schemaVersion)} is unsupported; this build reads v${GHOST_SCHEMA_VERSION}.`,
    );
  }
  if (typeof value.id !== "string" || value.id.length === 0) {
    throw new Error("Ghost id is missing.");
  }
  if (typeof value.trackId !== "string" || value.trackId.length === 0) {
    throw new Error("Ghost trackId is missing.");
  }
  if (!Number.isInteger(value.trackRevision)) {
    throw new Error("Ghost trackRevision must be an integer.");
  }
  if (
    typeof value.trackHash !== "string" ||
    !TRACK_HASH_PATTERN.test(value.trackHash)
  ) {
    throw new Error("Ghost trackHash must be 16 lowercase hex characters.");
  }
  if (typeof value.carId !== "string" || value.carId.length === 0) {
    throw new Error("Ghost carId is missing.");
  }
  if (typeof value.setupHash !== "string" || value.setupHash.length === 0) {
    throw new Error("Ghost setupHash is missing.");
  }

  const lap = value.lap;
  if (!isRecord(lap)) {
    throw new Error("Ghost lap is missing.");
  }
  if (lap.schemaVersion !== LAP_SCHEMA_VERSION) {
    throw new Error(
      `Ghost lap schema v${String(lap.schemaVersion)} is unsupported; this build reads v${LAP_SCHEMA_VERSION}.`,
    );
  }
  if (
    lap.trackId !== value.trackId ||
    lap.trackRevision !== value.trackRevision ||
    lap.carId !== value.carId ||
    lap.setupHash !== value.setupHash
  ) {
    throw new Error("Ghost lap identity does not match the ghost header.");
  }
  if (lap.valid !== true || !Array.isArray(lap.invalidReasons) || lap.invalidReasons.length > 0) {
    throw new Error("Only a valid lap can be stored as a ghost.");
  }
  if (typeof lap.lapTimeSeconds !== "number" || lap.lapTimeSeconds <= 0) {
    throw new Error("Ghost lap time is missing.");
  }
  const startTick = lap.startTick;
  const finishTick = lap.finishTick;
  if (
    typeof startTick !== "number" ||
    typeof finishTick !== "number" ||
    !Number.isInteger(startTick) ||
    !Number.isInteger(finishTick) ||
    finishTick <= startTick
  ) {
    throw new Error("Ghost lap tick range is invalid.");
  }

  const recording = value.recording;
  if (!isRecord(recording)) {
    throw new Error("Ghost recording is missing.");
  }
  if (recording.v !== SIM_REPLAY_VERSION) {
    throw new Error(
      `Ghost replay version v${String(recording.v)} is unsupported; this build reads v${SIM_REPLAY_VERSION}.`,
    );
  }
  if (recording.simTickHz !== SIM_TICK_HZ) {
    throw new Error(
      `Ghost replay tick rate ${String(recording.simTickHz)} does not match ${SIM_TICK_HZ}.`,
    );
  }
  if (!Array.isArray(recording.frames) || recording.frames.length === 0) {
    throw new Error("Ghost replay frames are missing.");
  }
  const frames = recording.frames as SimReplayFrame[];
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (!frame || frame.tick !== index + 1) {
      throw new Error(`Ghost replay frame ${index + 1} is out of order.`);
    }
  }
  if (frames.length !== finishTick) {
    throw new Error(
      `Ghost replay has ${frames.length} frames but the lap finished at tick ${finishTick}.`,
    );
  }
  if (!isRecord(recording.initialState) || recording.initialState.tick !== 0) {
    throw new Error("Ghost replay initial state must start at tick 0.");
  }
  if (
    !isRecord(recording.finalState) ||
    recording.finalState.tick !== finishTick
  ) {
    throw new Error("Ghost replay final state does not end at the lap finish.");
  }
  if (!isRecord(recording.car) || recording.car.id !== value.carId) {
    throw new Error("Ghost replay car does not match the ghost header.");
  }
  if (!isRecord(recording.setup)) {
    throw new Error("Ghost replay effective setup is missing.");
  }
  if (hashCarSetup(recording.setup as unknown as CarSetup) !== value.setupHash) {
    throw new Error("Ghost replay setup hash does not match the ghost header.");
  }
  if (options.track) {
    const expectedHash = hashTrackDefinition(options.track);
    if (
      value.trackId !== options.track.id ||
      value.trackRevision !== options.track.revision ||
      value.trackHash !== expectedHash
    ) {
      throw new Error("Ghost was recorded on different track data.");
    }
  }
  return value as unknown as GhostDefinition;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
