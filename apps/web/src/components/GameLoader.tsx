"use client";

import dynamic from "next/dynamic";

const GameShell = dynamic(() => import("./GameShell"), {
  ssr: false,
  loading: () => (
    <main className="game-placeholder">
      <section className="panel">
        <p className="eyebrow">Client boot</p>
        <h1>Loading engine shell...</h1>
      </section>
    </main>
  ),
});

export function GameLoader() {
  return <GameShell />;
}
