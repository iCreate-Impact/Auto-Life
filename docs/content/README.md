# Content workstream (B)

This folder is Workstream B's content handoff: asset pipeline, car/track art
briefs, audio plan, UI contracts, and requests to Workstream A.

## Status

| Chunk | Scope | State |
| --- | --- | --- |
| C0 | Branch, baseline checks | Done |
| C1 | Asset pipeline, manifest v1, validation, KTX2 proof | Done; aligned to A's `phase1-core` contract |
| C2 | Kestrel 240 GLB, LODs, preview | Next |
| C3 | Pipit 130, Varek 320, Solenne GT | Gated on A confirming the Kestrel GLB loads on WebGPU and WebGL2 |
| C4 | HUD against mock data | Can run while C3 is gated |
| C5 | Menus, car select, garage, settings, `/dev/ui` | Can run while C3 is gated |
| C6 | Engine/audio pipeline | Pending |
| C7 | Track/environment art | Track schema is available; gated on placeholder track and visual handoff |

C1 created no runtime car, track, audio, or UI assets. The public manifest is
valid but empty until C2.

A's schema handoff lives on `upstream/phase1-core` in
`docs/content/RESPONSES.md`; B is not merging that branch, and B did not adopt
its `AGENTS.md` commit/push change.

## Documents

- [ASSET_PIPELINE.md](./ASSET_PIPELINE.md): setup, commands, budgets, KTX2
  fallback, dependency record.
- [ASSET_MANIFEST.md](./ASSET_MANIFEST.md): Workstream A's manifest envelope and
  the `meta` fields B adds.
- [CAR_SPECS.md](./CAR_SPECS.md): A's authoritative dimensions for all four
  cars, B's mass/body proposals, and the wheel-node formula A must confirm.
- [TRACK_ART.md](./TRACK_ART.md): corrected Solaria GP and Northern Ridge
  briefs, plus the track-art gate.
- [REQUESTS.md](./REQUESTS.md): open decisions and contracts needed from A.
- [KTX2_POC.md](./KTX2_POC.md): Windows proof for `ktx2-encoder` with KTX-Software
  and Khronos glTF Validator results.
- [PR_NOTES.md](./PR_NOTES.md): target, dependency, review focus, and suggested
  commit message for the content PR.

## Hard boundaries

- B edits only `tools/assets/**`, `apps/web/public/assets/**`,
  `apps/web/src/components/{hud,menus,garage}/**`, and `docs/content/**`.
- A owns the runtime loader, physics, track data/schema, worker, and store.
- No commits or history changes from B. The user commits between chunks.
- All cars, tracks, brands, and audio are original and fictional.
