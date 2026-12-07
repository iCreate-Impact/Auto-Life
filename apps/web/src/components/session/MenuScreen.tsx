"use client";

import {
  PROTOTYPE_CAR_DEFINITION,
  SOLARIA_GP,
  SOLARIA_GP_LENGTH_M,
  SOLARIA_PRACTICE_RULES,
} from "@auto-life/shared";

import { useGameStore } from "@/game/store";

interface MenuScreenProps {
  onGarage: () => void;
}

export function MenuScreen({ onGarage }: MenuScreenProps) {
  const assetProgress = useGameStore((state) => state.assetProgress);
  const carAsset = useGameStore((state) => state.readyInfo?.carAsset);
  const ghost = useGameStore((state) => state.ghostCandidate);

  return (
    <div className="session-screen menu-screen">
      <header className="menu-head">
        <div>
          <p className="eyebrow">Phase 1 / Solaria practice</p>
          <h1>
            Auto<span>Life</span>
          </h1>
          <p className="lede">
            A deterministic 120 Hz driving session. Pick the Kestrel, learn the
            pit exit, then chase a clean lap.
          </p>
        </div>
        <div className="menu-status">
          <span className="status-dot" />
          <span>Simulation ready</span>
          <small>
            Assets {assetProgress?.fraction === null ? "manifest" : "verified"}
          </small>
        </div>
      </header>

      <div className="menu-grid">
        <button
          className="select-card selected"
          type="button"
          onClick={onGarage}
        >
          <span className="card-kicker">Circuit</span>
          <strong>{SOLARIA_GP.name}</strong>
          <p>
            {(SOLARIA_GP_LENGTH_M / 1000).toFixed(3)} km ·{" "}
            {SOLARIA_GP.sectors.length} sectors ·{" "}
            {SOLARIA_GP.pitLane?.boxes.length ?? 0} pit boxes
          </p>
          <span className="card-cta">Select circuit →</span>
        </button>

        <button
          className="select-card selected"
          type="button"
          onClick={onGarage}
        >
          <span className="card-kicker">Car</span>
          <strong>{PROTOTYPE_CAR_DEFINITION.name}</strong>
          <p>
            {PROTOTYPE_CAR_DEFINITION.drivetrain.layout.toUpperCase()} ·{" "}
            {Math.round(PROTOTYPE_CAR_DEFINITION.chassis.massKg)} kg ·{" "}
            {carAsset
              ? `LOD${carAsset.lod ?? 0} · build ${carAsset.buildId ?? "unknown"}`
              : "original fictional prototype"}
          </p>
          <span className="card-cta">Open garage →</span>
        </button>

        <article className="select-card locked">
          <span className="card-kicker">Phase 2</span>
          <strong>Pipit 130 / Northern Ridge</strong>
          <p>Locked mock content. Not part of the Phase 1 gate.</p>
          <span className="card-cta">Locked</span>
        </article>
      </div>

      <footer className="menu-footer">
        <div>
          <span>Session</span>
          <strong>
            {SOLARIA_PRACTICE_RULES.lapLimit} laps ·{" "}
            {Math.round((SOLARIA_PRACTICE_RULES.timeLimitSeconds ?? 0) / 60)}{" "}
            min limit
          </strong>
        </div>
        <div>
          <span>Best ghost</span>
          <strong>
            {ghost
              ? `${ghost.lap.lapTimeSeconds?.toFixed(3) ?? "—"} s · lap ${
                  ghost.lap.lapNumber
                }`
              : "none stored"}
          </strong>
        </div>
        <div>
          <span>Controls</span>
          <strong>WASD / pad · Esc pause · C camera</strong>
        </div>
      </footer>
    </div>
  );
}
