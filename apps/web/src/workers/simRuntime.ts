import {
  buildGhostPoseTrack,
  initVehiclePhysics,
  InputRecorder,
  RapierVehicleSimulation,
  replayRecording,
  SimulationRunner,
} from "@auto-life/physics";
import {
  applyPitLimiter,
  copySimSnapshot,
  createDefaultSetup,
  createGhostId,
  createPitBoxSpawn,
  createRaceVehicleSample,
  createSimTelemetry,
  createTimedSimSnapshot,
  GHOST_SCHEMA_VERSION,
  hashCarSetup,
  hashTrackDefinition,
  isLapRecordEligible,
  NEUTRAL_INPUT,
  PROTOTYPE_CAR_DEFINITION,
  RaceSession,
  SOLARIA_GP,
  SOLARIA_PRACTICE_RULES,
  RENDER_STATE_HZ,
  SIM_DT_SECONDS,
  SIM_PROTOCOL_VERSION,
  SIM_TICK_HZ,
  SimRenderStateWriter,
  STORE_UPDATE_HZ,
  TELEMETRY_HZ,
  validateCarSetup,
  validateGhostDefinition,
  type GhostDefinition,
  type InputFrame,
  type SimSnapshot,
  type SimStateChannel,
  type SimStats,
  type SimWorkerScope,
} from "@auto-life/shared";

const WAKE_INTERVAL_MS = Math.max(
  2,
  Math.round(1000 / SIM_TICK_HZ / 2),
);
const STATS_INTERVAL_MS = 1000 / STORE_UPDATE_HZ;

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function startSimWorker(scope: SimWorkerScope): void {
  let initialized = false;
  let initializing = false;
  let disposed = false;
  let running = false;
  let carSetup = createDefaultSetup(PROTOTYPE_CAR_DEFINITION);
  let simulation: RapierVehicleSimulation | null = null;
  let runner: SimulationRunner | null = null;
  let writer: SimRenderStateWriter | null = null;
  let channel: SimStateChannel = "message";
  let timerHandle: number | null = null;
  let latestInput: InputFrame = NEUTRAL_INPUT;
  let effectiveInput: InputFrame = NEUTRAL_INPUT;
  let session: RaceSession | null = null;
  let nextTelemetryMs = 0;
  let recorder: InputRecorder | null = null;
  let recording = false;
  let sessionRecorder: InputRecorder | null = null;
  let completedLapCount = 0;
  let sessionActive = false;
  let paused = false;
  let launchHold = true;

  const telemetry = createSimTelemetry();
  const raceSample = createRaceVehicleSample();

  /**
   * Holds the car in the pit box until the driver first asks to move. Without
   * this, a sloping pit lane lets an unattended car roll through the countdown
   * and out of its box. The held input is recorded, so replays reproduce it.
   */
  const resolveEffectiveInput = (): InputFrame => {
    const phase = session?.getPhase();
    if (
      launchHold &&
      phase === "running" &&
      (latestInput.throttle > 0.02 || latestInput.brake > 0.02)
    ) {
      launchHold = false;
    }
    const limited = session?.isPitLimiterActive()
      ? applyPitLimiter(
          latestInput,
          raceSample.speedMs,
          SOLARIA_PRACTICE_RULES.pitSpeedLimitKph,
          true,
        )
      : latestInput;
    if (launchHold || !session || phase === "countdown") {
      return { ...limited, throttle: 0, brake: 0, handbrake: true };
    }
    return limited;
  };

  let statsWindowStartMs = 0;
  let windowSteps = 0;
  let windowPublishes = 0;
  let windowAdvanceMs = 0;
  let windowAdvanceMsMax = 0;
  let windowStepMsMax = 0;
  let stepHzFiltered = 0;
  let publishHzFiltered = 0;

  const messageSnapshot = createTimedSimSnapshot();

  const publish = (snapshot: SimSnapshot): void => {
    const publishedAtEpochMs =
      scope.performance.timeOrigin + scope.performance.now();
    windowPublishes += 1;

    if (writer) {
      writer.write(snapshot, publishedAtEpochMs);
      return;
    }

    copySimSnapshot(messageSnapshot, snapshot);
    messageSnapshot.publishedAtEpochMs = publishedAtEpochMs;
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/render-state",
      snapshot: messageSnapshot,
    });
  };

  const publishStats = (nowMs: number): void => {
    if (!simulation || !runner) {
      return;
    }
    const windowSeconds = (nowMs - statsWindowStartMs) / 1000;
    const instantStepHz =
      windowSeconds > 0 ? windowSteps / windowSeconds : 0;
    const instantPublishHz =
      windowSeconds > 0 ? windowPublishes / windowSeconds : 0;
    stepHzFiltered =
      stepHzFiltered === 0
        ? instantStepHz
        : stepHzFiltered * 0.85 + instantStepHz * 0.15;
    publishHzFiltered =
      publishHzFiltered === 0
        ? instantPublishHz
        : publishHzFiltered * 0.85 + instantPublishHz * 0.15;

    const stats: SimStats = {
      tick: simulation.tick,
      simTimeSeconds: simulation.simTimeSeconds,
      stepHz: stepHzFiltered,
      publishHz: publishHzFiltered,
      stepMsAvg: windowSteps > 0 ? windowAdvanceMs / windowSteps : 0,
      stepMsMax: windowStepMsMax,
      stepBatchMsMax: windowAdvanceMsMax,
      droppedSeconds: runner.droppedSeconds,
      channel,
    };
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/stats",
      stats,
    });

    statsWindowStartMs = nowMs;
    windowSteps = 0;
    windowPublishes = 0;
    windowAdvanceMs = 0;
    windowAdvanceMsMax = 0;
    windowStepMsMax = 0;
  };

  const pump = (): void => {
    if (!running) {
      return;
    }
    timerHandle = null;

    const nowMs = scope.performance.now();
    const advanceStartMs = scope.performance.now();
    try {
      const report = runner?.advance(nowMs / 1000);
      const advanceMs = scope.performance.now() - advanceStartMs;
      if (report && report.steps > 0) {
        windowSteps += report.steps;
        windowAdvanceMs += advanceMs;
        windowAdvanceMsMax = Math.max(windowAdvanceMsMax, advanceMs);
        windowStepMsMax = Math.max(windowStepMsMax, report.stepMsMax);
      }
      if (
        simulation?.writeTelemetry &&
        nowMs >= nextTelemetryMs
      ) {
        simulation.writeTelemetry(telemetry);
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/telemetry",
          telemetry,
        });
        if (session) {
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/session",
            session: session.getSnapshot(),
          });
        }
        nextTelemetryMs = nowMs + 1000 / TELEMETRY_HZ;
      }
      if (nowMs - statsWindowStartMs >= STATS_INTERVAL_MS) {
        publishStats(nowMs);
      }
    } catch (error) {
      fail(toErrorMessage(error));
      return;
    }

    scheduleNext();
  };

  const scheduleNext = (): void => {
    if (!running) {
      return;
    }
    timerHandle = scope.setTimeout(pump, WAKE_INTERVAL_MS);
  };

  const publishSession = (): void => {
    if (!session) {
      return;
    }
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/session",
      session: session.getSnapshot(),
    });
  };

  const resetStatsWindow = (): void => {
    statsWindowStartMs = scope.performance.now();
    windowSteps = 0;
    windowPublishes = 0;
    windowAdvanceMs = 0;
    windowAdvanceMsMax = 0;
    windowStepMsMax = 0;
    nextTelemetryMs = statsWindowStartMs;
  };

  const fail = (message: string): void => {
    running = false;
    if (timerHandle !== null) {
      scope.clearTimeout(timerHandle);
      timerHandle = null;
    }
    scope.postMessage({
      v: SIM_PROTOCOL_VERSION,
      type: "sim/error",
      message,
      fatal: true,
    });
  };

  const rebuildSimulation = (resetInput: boolean): void => {
    if (resetInput) {
      latestInput = NEUTRAL_INPUT;
    }
    simulation?.dispose();
    simulation = new RapierVehicleSimulation(
      PROTOTYPE_CAR_DEFINITION,
      carSetup,
      undefined,
      { track: SOLARIA_GP, spawn: createPitBoxSpawn(SOLARIA_GP) },
    );
    latestInput = NEUTRAL_INPUT;
    effectiveInput = { ...NEUTRAL_INPUT, handbrake: true };
    launchHold = true;
    simulation.setInput(effectiveInput);
    session = new RaceSession(SOLARIA_GP, {
      carId: simulation.getCarId(),
      setupHash: hashCarSetup(carSetup),
      rules: SOLARIA_PRACTICE_RULES,
    });
    sessionRecorder = new InputRecorder();
    sessionRecorder.start(
      simulation,
      PROTOTYPE_CAR_DEFINITION,
      carSetup,
    );
    completedLapCount = 0;
    sessionActive = false;
    paused = false;
    runner = new SimulationRunner({
      simulation,
      publishEveryTicks: SIM_TICK_HZ / RENDER_STATE_HZ,
      onPublish: publish,
      nowMs: () => scope.performance.now(),
      onStep: (tick) => {
        if (!simulation || !session) {
          return;
        }
        simulation.writeRaceSample(raceSample);
        if (sessionRecorder) {
          sessionRecorder.record(tick, effectiveInput);
        }
        session.step(raceSample);
        if (recording && recorder) {
          recorder.record(tick, effectiveInput);
        }
        if (
          sessionRecorder &&
          session.getCompletedLapCount() > completedLapCount
        ) {
          completedLapCount = session.getCompletedLapCount();
          const lap = session.getLatestCompletedLap();
          if (lap && isLapRecordEligible(lap)) {
            try {
              const recording = sessionRecorder.snapshot(simulation);
              const trackHash = hashTrackDefinition(SOLARIA_GP);
              const ghost: GhostDefinition = {
                schemaVersion: GHOST_SCHEMA_VERSION,
                id: createGhostId(lap, trackHash),
                trackId: SOLARIA_GP.id,
                trackRevision: SOLARIA_GP.revision,
                trackHash,
                carId: simulation.getCarId(),
                setupHash: hashCarSetup(carSetup),
                lap,
                recording,
              };
              validateGhostDefinition(ghost, { track: SOLARIA_GP });
              scope.postMessage({
                v: SIM_PROTOCOL_VERSION,
                type: "sim/ghost-candidate",
                ghost,
              });
            } catch (error) {
              scope.postMessage({
                v: SIM_PROTOCOL_VERSION,
                type: "sim/error",
                message: `Ghost capture failed: ${toErrorMessage(error)}`,
                fatal: false,
              });
            }
          }
        }
        if (
          session.getPhase() === "running" &&
          completedLapCount > 0 &&
          session.isPitLimiterActive()
        ) {
          session.finish();
        }
        if (session.getPhase() === "finished") {
          sessionActive = false;
        }
        effectiveInput = resolveEffectiveInput();
        simulation.setInput(effectiveInput);
      },
    });
  };

  const initialize = async (
    stateBuffer: SharedArrayBuffer | null,
  ): Promise<void> => {
    if (initialized || initializing || disposed) {
      return;
    }
    initializing = true;

    try {
      channel = stateBuffer ? "shared" : "message";
      writer = stateBuffer ? new SimRenderStateWriter(stateBuffer) : null;

      await initVehiclePhysics();
      if (disposed) {
        return;
      }

      rebuildSimulation(false);

      initialized = true;
      running = true;
      statsWindowStartMs = scope.performance.now();
      nextTelemetryMs = statsWindowStartMs;

      scope.postMessage({
        v: SIM_PROTOCOL_VERSION,
        type: "sim/ready",
        info: {
          channel,
          simTickHz: SIM_TICK_HZ,
          renderStateHz: RENDER_STATE_HZ,
          stepSeconds: SIM_DT_SECONDS,
        },
      });
      scheduleNext();
    } catch (error) {
      if (!disposed) {
        fail(toErrorMessage(error));
      }
    } finally {
      initializing = false;
    }
  };

  const dispose = (): void => {
    disposed = true;
    running = false;
    if (timerHandle !== null) {
      scope.clearTimeout(timerHandle);
      timerHandle = null;
    }
    recording = false;
    recorder = null;
    sessionRecorder = null;
    simulation?.dispose();
    simulation = null;
    session = null;
    runner = null;
    writer = null;
    scope.close?.();
  };

  scope.onmessage = (event): void => {
    const message = event.data;
    if (message.v !== SIM_PROTOCOL_VERSION) {
      return;
    }
    switch (message.type) {
      case "sim/init": {
        void initialize(message.stateBuffer);
        break;
      }
      case "sim/input": {
        latestInput = sessionActive && !paused ? message.input : NEUTRAL_INPUT;
        effectiveInput = resolveEffectiveInput();
        simulation?.setInput(effectiveInput);
        break;
      }
      case "sim/session-start": {
        if (!initialized) {
          break;
        }
        if (message.setup) {
          try {
            carSetup = validateCarSetup(
              PROTOTYPE_CAR_DEFINITION,
              message.setup,
            );
          } catch (error) {
            scope.postMessage({
              v: SIM_PROTOCOL_VERSION,
              type: "sim/error",
              message: `Session setup was rejected: ${toErrorMessage(error)}`,
              fatal: false,
            });
            break;
          }
        }
        rebuildSimulation(true);
        session?.start();
        sessionActive = true;
        paused = false;
        resetStatsWindow();
        if (!running) {
          running = true;
          scheduleNext();
        }
        publishSession();
        break;
      }
      case "sim/pause": {
        if (!initialized || !session || session.getSnapshot().phase === "finished") {
          break;
        }
        session.pause();
        paused = true;
        running = false;
        if (timerHandle !== null) {
          scope.clearTimeout(timerHandle);
          timerHandle = null;
        }
        publishSession();
        break;
      }
      case "sim/resume": {
        if (!initialized || !session || !paused) {
          break;
        }
        paused = false;
        session.resume();
        running = true;
        resetStatsWindow();
        scheduleNext();
        publishSession();
        break;
      }
      case "sim/restart": {
        if (!initialized) {
          break;
        }
        rebuildSimulation(true);
        session?.start();
        sessionActive = true;
        paused = false;
        resetStatsWindow();
        if (!running) {
          running = true;
          scheduleNext();
        }
        publishSession();
        break;
      }
      case "sim/session-finish": {
        if (!initialized || !session) {
          break;
        }
        session.finish();
        sessionActive = false;
        publishSession();
        break;
      }
      case "sim/record-start": {
        if (!initialized || recording) {
          break;
        }
        rebuildSimulation(true);
        if (!simulation) {
          break;
        }
        session?.start();
        sessionActive = true;
        recorder = new InputRecorder();
        recorder.start(
          simulation,
          PROTOTYPE_CAR_DEFINITION,
          carSetup,
        );
        recording = true;
        statsWindowStartMs = scope.performance.now();
        windowSteps = 0;
        windowPublishes = 0;
        windowAdvanceMs = 0;
        windowAdvanceMsMax = 0;
        windowStepMsMax = 0;
        nextTelemetryMs = statsWindowStartMs;
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/recording-started",
        });
        break;
      }
      case "sim/record-stop": {
        if (!recording || !recorder || !simulation) {
          break;
        }
        recording = false;
        const completed = recorder.finish(simulation);
        recorder = null;
        scope.postMessage({
          v: SIM_PROTOCOL_VERSION,
          type: "sim/recording",
          recording: completed,
        });
        break;
      }
      case "sim/replay": {
        try {
          const result = replayRecording(
            message.recording,
            SOLARIA_GP,
            { spawn: createPitBoxSpawn(SOLARIA_GP) },
          );
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/replay-result",
            result,
          });
        } catch (error) {
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/error",
            message: toErrorMessage(error),
            fatal: false,
          });
        }
        break;
      }
      case "sim/ghost-load": {
        if (!initialized || !simulation) {
          break;
        }
        const wasRunning = running;
        running = false;
        if (timerHandle !== null) {
          scope.clearTimeout(timerHandle);
          timerHandle = null;
        }
        try {
          validateGhostDefinition(message.ghost, { track: SOLARIA_GP });
          const result = buildGhostPoseTrack(
            message.ghost.recording,
            SOLARIA_GP,
            message.ghost.lap.startTick,
            message.ghost.lap.finishTick ?? 0,
            message.ghost.lap.lapTimeSeconds ?? 0,
            { spawn: createPitBoxSpawn(SOLARIA_GP) },
          );
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/ghost-pose",
            ghostId: message.ghost.id,
            poseTrack: result.poseTrack,
            replay: result.replay,
          });
        } catch (error) {
          scope.postMessage({
            v: SIM_PROTOCOL_VERSION,
            type: "sim/error",
            message: `Ghost load failed: ${toErrorMessage(error)}`,
            fatal: false,
          });
        } finally {
          if (!disposed && wasRunning) {
            running = true;
            resetStatsWindow();
            scheduleNext();
          }
        }
        break;
      }
      case "sim/dispose": {
        dispose();
        break;
      }
      default: {
        break;
      }
    }
  };
}
