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
- **Elevation-aware terrain.** The road is elevated up to about 22.5 m, while
  the visual/physics ground is a flat slab below it. A later environment pass
  should follow the track edge or add run-off terrain. The sampled collider road
  is correct today; this is a presentation/off-track gap.

## Race rules follow-ups

- **Cut detection refinement.** M2b flags a forward projection jump larger than
  the car's plausible travel. A later pass can add gate-plane crossing checks
  and a lateral corridor so a very short cut that stays under the jump threshold
  is also rejected.
- **Wall-contact invalidation.** `SessionRules.trackLimits.maxWallContactSeconds`
  is published, but the sim does not expose wall-contact duration yet. Wire it
  with the damage/contact milestone rather than inventing a collision flag.
