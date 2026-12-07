"use client";

import type { CarSetup } from "@auto-life/shared";
import { useEffect, useState } from "react";

import { getGameControls } from "@/game/controls";
import { useGameStore } from "@/game/store";
import { GarageScreen } from "./GarageScreen";
import { MenuScreen } from "./MenuScreen";
import { ResultsScreen } from "./ResultsScreen";
import { SessionHud } from "./SessionHud";

type Screen = "menu" | "garage" | "preparing" | "session" | "results";

export function SessionFlow() {
  const [screen, setScreen] = useState<Screen>("menu");
  const session = useGameStore((state) => state.simSession);
  const notice = useGameStore((state) => state.notice);
  const setNotice = useGameStore((state) => state.setNotice);
  const effectiveScreen: Screen =
    screen === "session" && session?.phase === "finished"
      ? "results"
      : screen;

  useEffect(() => {
    if (!notice) {
      return;
    }
    const handle = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(handle);
  }, [notice, setNotice]);

  const sessionPhase = session?.phase;
  useEffect(() => {
    if (screen !== "preparing" || !sessionPhase) {
      return;
    }
    if (
      sessionPhase === "countdown" ||
      sessionPhase === "running" ||
      sessionPhase === "paused"
    ) {
      const handle = window.setTimeout(() => setScreen("session"), 500);
      return () => window.clearTimeout(handle);
    }
  }, [screen, sessionPhase]);

  const start = (setup: CarSetup): void => {
    setNotice(null);
    setScreen("preparing");
    getGameControls()?.startSession(setup);
  };

  const restart = (): void => {
    setNotice(null);
    setScreen("preparing");
    getGameControls()?.restartSession();
  };

  const garage = (): void => {
    getGameControls()?.finishSession();
    setScreen("garage");
  };

  return (
    <>
      {effectiveScreen === "menu" ? (
        <MenuScreen onGarage={() => setScreen("garage")} />
      ) : null}

      {effectiveScreen === "garage" ? (
        <GarageScreen
          onBack={() => setScreen("menu")}
          onStart={start}
        />
      ) : null}

      {effectiveScreen === "preparing" ? (
        <PreparingOverlay
          onCancel={() => {
            getGameControls()?.finishSession();
            setScreen("garage");
          }}
        />
      ) : null}

      {effectiveScreen === "session" && session ? (
        <>
          <SessionHud session={session} />
          {session.phase === "paused" ? (
            <PauseOverlay
              onResume={() => getGameControls()?.resumeSession()}
              onRestart={restart}
              onGarage={garage}
            />
          ) : null}
        </>
      ) : null}

      {effectiveScreen === "results" && session ? (
        <ResultsScreen
          session={session}
          onRestart={restart}
          onGarage={() => setScreen("garage")}
          onMenu={() => setScreen("menu")}
        />
      ) : null}

      {notice ? (
        <div className="sim-notice" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="link-button"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </>
  );
}

function PreparingOverlay({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="session-screen loading-screen" role="status">
      <section className="loading-card">
        <p className="eyebrow">Pit box</p>
        <h1>Preparing the Kestrel</h1>
        <p className="lede">
          Resetting the deterministic 120 Hz simulation, warming tyres and
          placing the car in the Solaria pit box.
        </p>
        <div className="loading-bar">
          <span />
        </div>
        <div className="loading-steps">
          <span>Physics worker</span>
          <span>Track colliders</span>
          <span>Pit box spawn</span>
        </div>
        <button className="link-button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </section>
    </div>
  );
}

interface PauseOverlayProps {
  onResume: () => void;
  onRestart: () => void;
  onGarage: () => void;
}

function PauseOverlay({
  onResume,
  onRestart,
  onGarage,
}: PauseOverlayProps) {
  return (
    <div className="session-screen pause-screen" role="dialog">
      <section className="pause-card">
        <p className="eyebrow">Session paused</p>
        <h1>Controls locked</h1>
        <p className="lede">
          The simulation is frozen at the current tick. Resume preserves the
          same deterministic state.
        </p>
        <div className="button-row">
          <button className="primary-button" type="button" onClick={onResume}>
            Resume
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={onRestart}
          >
            Restart
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={onGarage}
          >
            Garage
          </button>
        </div>
        <small>Esc also resumes.</small>
      </section>
    </div>
  );
}
