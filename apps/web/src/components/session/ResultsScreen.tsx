"use client";

import {
  SOLARIA_GP,
  type GhostDefinition,
  type LapSummary,
  type SessionSnapshot,
} from "@auto-life/shared";
import { useEffect, useRef, useState } from "react";

import { getGameControls } from "@/game/controls";
import { useGameStore } from "@/game/store";
import {
  formatLapTime,
  formatSector,
  lapInvalidLabel,
  sortedLapBoard,
} from "./format";

interface ResultsScreenProps {
  session: SessionSnapshot;
  onRestart: () => void;
  onGarage: () => void;
  onMenu: () => void;
}

export function ResultsScreen({
  session,
  onRestart,
  onGarage,
  onMenu,
}: ResultsScreenProps) {
  const ghost = useGameStore((state) => state.ghostCandidate);
  const ghostStatus = useGameStore((state) => state.ghostStatus);
  const [message, setMessage] = useState<string | null>(null);
  const [storedGhosts, setStoredGhosts] = useState<GhostDefinition[]>([]);
  const [ghostRefresh, setGhostRefresh] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const laps = sortedLapBoard(session.completedLaps);
  const best = session.bestLapTimeSeconds;
  const last = session.lastLap?.lapTimeSeconds ?? null;

  useEffect(() => {
    let active = true;
    const controls = getGameControls();
    if (!controls) {
      return;
    }
    void controls
      .listGhosts()
      .then((ghosts) => {
        if (active) {
          setStoredGhosts(ghosts);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      active = false;
    };
  }, [ghostRefresh]);

  const run = async (action: () => Promise<void> | void): Promise<void> => {
    try {
      setMessage(null);
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="session-screen results-screen">
      <header className="session-screen-head">
        <div>
          <p className="eyebrow">Session complete / {SOLARIA_GP.name}</p>
          <h1>Pit summary</h1>
        </div>
        <span className="tag">Practice</span>
      </header>

      <div className="results-grid">
        <section className="results-summary">
          <dl className="summary-numbers">
            <div>
              <dt>Best lap</dt>
              <dd>{formatLapTime(best)}</dd>
            </div>
            <div>
              <dt>Last lap</dt>
              <dd>{formatLapTime(last)}</dd>
            </div>
            <div>
              <dt>Laps</dt>
              <dd>{session.completedLaps.length}</dd>
            </div>
            <div>
              <dt>Distance</dt>
              <dd>{(session.distanceTravelledM / 1000).toFixed(2)} km</dd>
            </div>
          </dl>

          <div className="ghost-card">
            <p className="eyebrow">Ghost</p>
            {ghost ? (
              <>
                <strong>
                  {formatLapTime(ghost.lap.lapTimeSeconds)} · lap{" "}
                  {ghost.lap.lapNumber}
                </strong>
                <small>
                  {ghostStatus === "ready"
                    ? "Pose track built and ready."
                    : `Status: ${ghostStatus}`}
                </small>
                <div className="button-row">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() =>
                      void run(() =>
                        getGameControls()?.exportBestGhost("json"),
                      )
                    }
                  >
                    Export JSON
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() =>
                      void run(() =>
                        getGameControls()?.exportBestGhost("binary"),
                      )
                    }
                  >
                    Export binary
                  </button>
                </div>
              </>
            ) : (
              <p className="muted">
                No valid lap qualified for a ghost this session.
              </p>
            )}
            <button
              className="link-button"
              type="button"
              onClick={() => fileRef.current?.click()}
            >
              Import a ghost file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.alghost,application/json,application/octet-stream"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  void run(async () => {
                    await getGameControls()?.importGhostFile(file);
                    setGhostRefresh((value) => value + 1);
                  });
                }
              }}
            />
          </div>

          <div className="stored-ghosts">
            <div className="garage-section-head">
              <h2>Stored ghosts</h2>
              <span className="tag">{storedGhosts.length}</span>
            </div>
            {storedGhosts.length === 0 ? (
              <p className="muted">No ghosts stored for this circuit.</p>
            ) : (
              <ul>
                {storedGhosts.map((stored) => (
                  <li key={stored.id}>
                    <span>
                      <b>{formatLapTime(stored.lap.lapTimeSeconds)}</b>
                      <small>
                        L{stored.lap.lapNumber} ·{" "}
                        {stored.recording.frames.length} ticks
                      </small>
                    </span>
                    <button
                      className="link-button"
                      type="button"
                      onClick={() =>
                        void run(async () => {
                          await getGameControls()?.loadGhostById(stored.id);
                        })
                      }
                    >
                      Load
                    </button>
                    <button
                      className="link-button danger-link"
                      type="button"
                      onClick={() =>
                        void run(async () => {
                          await getGameControls()?.deleteGhostById(stored.id);
                          setGhostRefresh((value) => value + 1);
                        })
                      }
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {message ? <p className="form-error">{message}</p> : null}

          <div className="button-row">
            <button
              className="primary-button"
              type="button"
              onClick={onRestart}
            >
              Restart session
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={onGarage}
            >
              Garage
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={onMenu}
            >
              Menu
            </button>
          </div>
        </section>

        <section className="results-laps">
          <h2>Lap sheets</h2>
          {laps.length === 0 ? (
            <p className="muted">
              No laps completed. Restart and cross the line at least once.
            </p>
          ) : (
            <div className="lap-table-wrap">
              <table className="lap-table">
                <thead>
                  <tr>
                    <th>Lap</th>
                    <th>Time</th>
                    <th>S1</th>
                    <th>S2</th>
                    <th>S3</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {laps.map((lap) => (
                    <LapRow key={lap.lapNumber} lap={lap} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LapRow({ lap }: { lap: LapSummary }) {
  return (
    <tr className={lap.valid ? "" : "invalid"}>
      <td>L{lap.lapNumber}</td>
      <td>{formatLapTime(lap.lapTimeSeconds)}</td>
      <td>{formatSector(lap.sectors[0])}</td>
      <td>{formatSector(lap.sectors[1])}</td>
      <td>{formatSector(lap.sectors[2])}</td>
      <td>
        {lap.valid ? (
          <span className="valid-chip">Valid</span>
        ) : (
          <span className="invalid-chip">
            {lap.invalidReasons.map(lapInvalidLabel).join(", ") || "Invalid"}
          </span>
        )}
      </td>
    </tr>
  );
}
