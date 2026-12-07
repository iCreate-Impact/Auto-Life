export {
  DEFAULT_QUALITY_TIER,
  PROTOCOL_VERSION,
  QUALITY_TIERS,
  RENDER_STATE_HZ,
  SIM_DT_SECONDS,
  SIM_TICK_HZ,
  STORE_UPDATE_HZ,
  TELEMETRY_HZ,
} from "./constants";
export type { QualityTier } from "./constants";
export {
  CAR_SCHEMA_VERSION,
  CAR_WHEEL_IDS,
  PROTOTYPE_CAR_DEFINITION,
  validateCarDefinition,
} from "./carDefinition";
export type {
  AeroDefinition,
  BrakeDefinition,
  CarDefinition,
  CarSetupDefinition,
  CarWheelId,
  ChassisDefinition,
  DefaultGearboxMode,
  DifferentialDefinition,
  DrivetrainDefinition,
  DrivetrainLayout,
  EngineDefinition,
  EngineTorquePoint,
  GearboxDefinition,
  PacejkaCoefficients,
  SteeringDefinition,
  SuspensionDefinition,
  TireCompound,
  TireSetDefinition,
  TurboDefinition,
  Vec3,
  WheelDefinition,
} from "./carDefinition";
export {
  CAR_SETUP_VERSION,
  createDefaultSetup,
  hashCarSetup,
  validateCarSetup,
  validateCarSetupLimits,
  validateCarSetupValues,
} from "./carSetup";
export type {
  AxlePair,
  AxleRange,
  CarSetup,
  CarSetupLimits,
  CarSetupValues,
  GearRatioLimits,
  SetupRange,
} from "./carSetup";
export {
  CAR_DIMENSIONS,
  carDimensionsById,
} from "./carDimensions";
export type { CarDimensions } from "./carDimensions";
export { TIRE_COMPOUND_IDS, TIRE_COMPOUNDS } from "./tireCompounds";
export type {
  TireCompoundDefinition,
  TireCoreThermalDefinition,
  TirePressureDefinition,
  TireSurfaceThermalDefinition,
  TireThermalDefinition,
  TireWearDefinition,
} from "./tireCompounds";
export {
  INPUT_AXIS_STEPS,
  INPUT_QUANTIZATION,
  NEUTRAL_INPUT,
  quantizeAxis,
  sanitizeInputFrame,
} from "./input";
export type { GearboxMode, InputFrame } from "./input";
export {
  sampleTrackSpline,
  type TrackSample,
  type TrackSamplingResult,
} from "./trackGeometry";
export {
  TRACK_INTERPOLATION,
  TRACK_SCHEMA_VERSION,
} from "./trackDefinition";
export type {
  TrackBounds,
  TrackControlPoint,
  TrackDefinition,
  TrackGate,
  TrackGateKind,
  TrackKerb,
  TrackKind,
  TrackPitBox,
  TrackPitLane,
  TrackRacingLinePoint,
  TrackSector,
  TrackSide,
  TrackSplineDefinition,
  TrackSurfaceKind,
  TrackSurfaceZone,
  TrackWall,
} from "./trackDefinition";
export { validateTrackDefinition } from "./trackValidation";
export { PLACEHOLDER_TRACK } from "./tracks/placeholderTrack";
export {
  SOLARIA_GP,
  SOLARIA_GP_CORNER_COUNT,
  SOLARIA_GP_LENGTH_M,
} from "./tracks/solariaGp";
export { SOLARIA_PRACTICE_RULES } from "./practiceSession";
export {
  createPitBoxSpawn,
  type TrackSpawnPoint,
} from "./pitSpawn";
export { buildTrackMesh } from "./trackMesh";
export type {
  TrackMeshData,
  TrackMeshSection,
  TrackMeshSet,
  TrackRunoffSection,
} from "./trackMesh";
export {
  RACE_RULES,
  RACE_SESSION_VERSION,
  RaceSession,
  createRaceVehicleSample,
  isLapRecordEligible,
  isPointInPitLane,
  wheelsOnTrack,
} from "./raceSession";
export type {
  RaceSessionOptions,
  RaceVehicleSample,
  RaceWheelSample,
} from "./raceSession";
export {
  TrackProjector,
  forwardDeltaS,
  wrapS,
} from "./trackProjection";
export type { TrackProjection } from "./trackProjection";
export { applyPitLimiter } from "./pitLimiter";
export { LAP_SCHEMA_VERSION } from "./lap";
export type {
  LapInvalidReason,
  LapSummary,
  SectorTime,
  SessionKind,
} from "./lap";
export { SESSION_SCHEMA_VERSION } from "./session";
export type {
  SessionPhase,
  SessionRules,
  SessionSnapshot,
} from "./session";
export {
  createGhostId,
  createGhostPoseTrack,
  GHOST_POSE_SAMPLE_HZ,
  GHOST_POSE_TRACK_VERSION,
  GHOST_SCHEMA_VERSION,
  ghostPoseTrackBytes,
  sampleGhostPose,
} from "./ghost";
export type {
  GhostDefinition,
  GhostPoseColumns,
  GhostPoseSample,
  GhostPoseSampleOut,
  GhostPoseTrack,
} from "./ghost";
export {
  decodeGhostBinary,
  decodeGhostJson,
  encodeGhostBinary,
  encodeGhostJson,
  validateGhostDefinition,
} from "./ghostCodec";
export type { GhostValidationOptions } from "./ghostCodec";
export { hashTrackDefinition, stableJson } from "./trackHash";
export {
  createTelemetryLap,
  TELEMETRY_RECORDING_VERSION,
  TELEMETRY_SURFACE_CODES,
  TELEMETRY_WHEEL_COUNT,
  TELEMETRY_WHEEL_STRIDE,
  telemetryLapBytes,
  telemetryWheelIndex,
} from "./telemetryRecording";
export type {
  TelemetryColumns,
  TelemetryLap,
  TelemetryLapDebugJson,
  TelemetryLapMeta,
  TelemetrySurfaceCode,
} from "./telemetryRecording";
export {
  ASSET_MANIFEST_SCHEMA_VERSION,
  computeAssetManifestBuildId,
  validateAssetManifest,
} from "./assetManifest";
export type {
  AssetBounds,
  AssetEntry,
  AssetKind,
  AssetManifest,
  AssetMeta,
  AssetZone,
  AssetZoneKind,
} from "./assetManifest";
export {
  applyDeadzone,
  applyResponseCurve,
  applySteeringAssists,
  DEFAULT_STEERING_ASSIST,
  speedSensitiveSteerScale,
} from "./inputAssists";
export type { SteeringAssistConfig } from "./inputAssists";
export { CAR_SPAWN, GROUND_SIZE_M, WORLD_OBSTACLES } from "./world";
export type { WorldObstacle } from "./world";
export {
  copySimSnapshot,
  copySimVehicleState,
  copyTimedSimSnapshot,
  createSimSnapshot,
  createTimedSimSnapshot,
  interpolateSimVehicleState,
  SIM_WHEEL_COUNT,
} from "./simState";
export type {
  SimSnapshot,
  SimVehicleState,
  SimWheelState,
  TimedSimSnapshot,
} from "./simState";
export {
  createSimRenderStateBuffer,
  SIM_STATE_BUFFER_BYTES,
  SIM_STATE_HEADER_BYTES,
  SIM_STATE_MAGIC,
  SIM_STATE_SLOT_BYTES,
  SIM_STATE_SLOT_COUNT,
  SIM_STATE_VERSION,
  SimRenderStateReader,
  SimRenderStateWriter,
} from "./simStateRing";
export {
  hashVehicleDeterministicState,
  SIM_REPLAY_HASH_ALGORITHM,
  SIM_REPLAY_VERSION,
} from "./simReplay";
export type {
  SimReplayFrame,
  SimReplayRecording,
  SimReplayResult,
  VehicleDeterministicState,
  VehicleWheelDeterministicState,
} from "./simReplay";
export {
  createSimTelemetry,
  createTireTelemetry,
  SIM_TELEMETRY_VERSION,
} from "./simTelemetry";
export type {
  SimTelemetry,
  SimTireTelemetry,
} from "./simTelemetry";
export { SIM_PROTOCOL_VERSION } from "./simProtocol";
export type {
  MainToSimMessage,
  SimDisposeMessage,
  SimErrorMessage,
  SimInitMessage,
  SimReadyInfo,
  SimReadyMessage,
  SimRecordStartMessage,
  SimRecordStopMessage,
  SimRecordingMessage,
  SimRecordingStartedMessage,
  SimRenderStateMessage,
  SimReplayRequestMessage,
  SimReplayResultMessage,
  SimStateChannel,
  SimStats,
  SimStatsMessage,
  SimTelemetryMessage,
  SimToMainMessage,
  SimWorkerScope,
} from "./simProtocol";
