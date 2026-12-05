# Ideas and deferred work

Out-of-scope items are recorded here instead of being half-implemented.

## M4 vehicle model candidates

- **`aero.groundEffect` (deferred, not removed).** The field is authored in the
  car JSON (`min`, `max`, `gains`) but `updateAero` does not read it yet. This
  is intentional: ride-height-sensitive downforce needs a measured setup sweep
  and a handling review before it changes the baseline. It is listed again in
  `PHASE2B_REPORT.md` so it cannot be forgotten. Do not tune it expecting a
  change until M4 implements and measures it.
- **Full pit-road geometry.** Solaria GP has pit-lane data, box positions and a
  limiter, but no pit-road visual/collider ribbon yet. Adding it should reuse
  the sampled-centreline offset helper from `trackMesh`, not a second hand-built
  road.
- **Elevation-aware terrain.** The road is elevated up to about 22.5 m. Gravel
  and grass runoff now follow the sampled road elevation for 10 m each side, but
  terrain beyond that strip is still a flat fallback slab. A later environment
  pass should extend the terrain or blend it into the runoff edge.

## Race rules follow-ups

- **Wall-contact invalidation.** `SessionRules.trackLimits.maxWallContactSeconds`
  is published, but the sim does not expose wall-contact duration yet. Wire it
  with the damage/contact milestone rather than inventing a collision flag.
- **Gate-corridor validation at race pace.** The deterministic tests cover
  skipped, out-of-order, and out-of-corridor gates, but there is no recorded
  player lap that exercises every gate at speed. Re-check once a real replay
  exists.
