"use client";

import {
  SOLARIA_GP,
  SOLARIA_PRACTICE_RULES,
  type SessionSnapshot,
} from "@auto-life/shared";

import { useGameStore } from "@/game/store";
import {
  formatCountdown,
  formatDelta,
  formatLapTime,
  formatSector,
  lapInvalidLabel,
  sortedLapBoard,
} from "./format";

interface SessionHudProps {
  session: SessionSnapshot;
}

export function SessionHud({ session }: SessionHudProps) {
  const telemetry = useGameStore((state) => state.simTelemetry);
  const speedMs = useGameStore((state) => state.hudSpeedMs);
  const ghostDelta = useGameStore((state) => state.ghostDeltaSeconds);
  const ghostStatus = useGameStore((state) => state.ghostStatus);
  const ghost = useGameStore((state) => state.ghostCandidate);

  const lapLimit = SOLARIA_PRACTICE_RULES.lapLimit ?? 0;
  const completed = session.completedLaps.length;
  const outLap = session.currentLapInvalidReasons.includes("outLap");
  const remaining = Math.max(0, lapLimit - completed);
  const inLap = !outLap && completed > 0 && remaining <= 1;
  const lapLabel = outLap
    ? "OUT LAP"
    : inLap
      ? "IN LAP"
      : `LAP ${session.currentLapNumber} / ${lapLimit}`;
  const lastSectors = session.lastLap?.sectors ?? [];
  const board = sortedLapBoard(session.completedLaps).slice(0, 5);
  const speedKph = Math.round(speedMs * 3.6);
  const rpm = Math.round(telemetry?.engineRpm ?? 0);
  const gear = telemetry?.gear ?? 0;
  const limiter = session.pitLimiterActive;

  const prompt = buildPrompt(session, outLap, inLap, lapLimit, completed);

  return (
    <div className="race-hud" aria-live="polite">
      <section className="race-hud-panel race-hud-timing">
        <div className="race-hud-event">
          <span>{SOLARIA_GP.name}</span>
          <span className="tag">Practice</span>
        </div>
        <div className="race-hud-lap">
          <strong>{lapLabel}</strong>
          <span>{formatLapTime(session.currentLapTimeSeconds)}</span>
        </div>
        <dl className="timing-grid">
          <div>
            <dt>Last</dt>
            <dd>{formatLapTime(session.lastLap?.lapTimeSeconds ?? null)}</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd className="best">
              {formatLapTime(session.bestLapTimeSeconds)}
            </dd>
          </div>
          <div>
            <dt>Delta</dt>
            <dd
              className={
                ghostDelta === null
                  ? "muted"
                  : ghostDelta <= 0
                    ? "positive"
                    : "negative"
              }
            >
              {ghostDelta === null ? "—" : formatDelta(ghostDelta)}
            </dd>
          </div>
        </dl>
        <div className="sector-row">
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className={
                session.currentSectorIndex === index + 1 ? "active" : ""
              }
            >
              S{index + 1}{" "}
              <b>{formatSector(lastSectors[index])}</b>
            </span>
          ))}
        </div>
        <div className="lap-flags">
          {session.pitSpeeding ? (
            <span className="flag danger">Pit speeding</span>
          ) : null}
          {session.offTrack &&
            !session.pitLimiterActive &&
            !session.currentLapInvalidReasons.includes("offTrack") ? (
            <span className="flag danger">Off track</span>
          ) : null}
          {session.currentLapInvalidReasons.map((reason) => (
            <span className="flag" key={reason}>
              {lapInvalidLabel(reason)}
            </span>
          ))}
          {ghost ? (
            <span className="flag ghost-flag">
              Ghost {ghostStatus === "ready" ? "live" : ghostStatus}
            </span>
          ) : null}
        </div>
      </section>

      <section className="race-hud-panel race-hud-speed">
        <span className="speed-value">{speedKph}</span>
        <span className="speed-unit">km/h</span>
        <div className="gear-row">
          <b>{gear === 0 ? "N" : gear < 0 ? "R" : gear}</b>
          <span>{rpm.toLocaleString("en-US")} rpm</span>
        </div>
        {limiter ? <span className="limiter">LIMITER</span> : null}
      </section>

      <section className="race-hud-panel race-hud-prompt">
        <p>{prompt}</p>
        <small>
          Esc pause · R disabled in session · F4 assists · C camera
        </small>
      </section>

      <section className="race-hud-panel race-hud-board">
        <h2>Lap board</h2>
        {board.length === 0 ? (
          <p className="muted">No completed laps yet.</p>
        ) : (
          <ol>
            {board.map((lap) => (
              <li
                key={lap.lapNumber}
                className={lap.valid ? "" : "invalid"}
              >
                <span>L{lap.lapNumber}</span>
                <b>{formatLapTime(lap.lapTimeSeconds)}</b>
                <small>{lap.valid ? "valid" : "no time"}</small>
              </li>
            ))}
          </ol>
        )}
      </section>

      {session.phase === "countdown" ? (
        <div className="countdown" aria-live="assertive">
          <span>{formatCountdown(session.countdownRemainingSeconds)}</span>
          <small>Pit box · engine on</small>
        </div>
      ) : null}
    </div>
  );
}

function buildPrompt(
  session: SessionSnapshot,
  outLap: boolean,
  inLap: boolean,
  lapLimit: number,
  completed: number,
): string {
  if (session.phase === "paused") {
    return "Session paused.";
  }
  if (outLap) {
    return "Pit exit · out lap. Cross the start line to open a timed lap.";
  }
  if (inLap) {
    return "In lap · enter the pit lane to finish, or cross the line for your final lap.";
  }
  if (session.pitLimiterActive) {
    return `Pit limiter active · ${SOLARIA_PRACTICE_RULES.pitSpeedLimitKph} km/h.`;
  }
  if (session.pitSpeeding) {
    return "Pit speeding · slow to the limit immediately.";
  }
  if (session.currentLapInvalidReasons.length > 0) {
    return `Lap invalid: ${session.currentLapInvalidReasons
      .map(lapInvalidLabel)
      .join(", ")}.`;
  }
  const hotNumber = Math.max(1, completed);
  return `Hot lap ${Math.min(hotNumber, lapLimit - 1)} of ${Math.max(
    0,
    lapLimit - 1,
  )} · push for a valid time.`;
}
