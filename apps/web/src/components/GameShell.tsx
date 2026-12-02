"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { GameClient } from "@/game/GameClient";
import { useGameStore } from "@/game/store";

export default function GameShell() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phase = useGameStore((state) => state.phase);
  const backend = useGameStore((state) => state.backend);
  const renderMode = useGameStore((state) => state.renderMode);
  const tier = useGameStore((state) => state.tier);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const error = useGameStore((state) => state.error);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const client = new GameClient(container);
    return () => client.dispose();
  }, []);

  return (
    <main className="game-root">
      <div className="game-canvas-host" ref={containerRef} />

      {phase === "ready" ? (
        <>
          <div className="game-hud" aria-hidden="true">
            <span className="game-hud-dot" />
            <span>{backend ?? "renderer"}</span>
            <span className="game-hud-sep" />
            <span>{renderMode ?? "boot"}</span>
            <span className="game-hud-sep" />
            <span>{tier ?? "quality"}</span>
            <span className="game-hud-sep" />
            <span>C · {cameraMode}</span>
            <span className="game-hud-preview">preview</span>
          </div>
          <Link className="game-exit" href="/">
            Exit
          </Link>
        </>
      ) : null}

      {phase === "booting" ? (
        <div className="game-boot">
          <section className="game-boot-card">
            <p className="eyebrow">Phase 0 / Chunk 2</p>
            <h1>Starting renderer</h1>
            <p className="lede">
              Detecting WebGPU, transferring the canvas to the render worker,
              and building the test track.
            </p>
          </section>
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="game-error">
          <section className="game-boot-card">
            <p className="eyebrow">Renderer error</p>
            <h1>Could not start the scene.</h1>
            <p className="lede">
              {error ?? "The renderer failed without a diagnostic message."}
            </p>
            <div className="actions">
              <Link className="button" href="/">
                Back to overview
              </Link>
              <Link className="text-link" href="/play?render=main">
                Retry on main thread
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
