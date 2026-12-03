# Track and environment art

C1 builds no track art. Workstream A owns the track spline, elevation,
collision surface, checkpoint/sector data, and the track-data schema. B owns
the modular visual kit and environment art that reads from A's data.

A's `phase1-core` handoff provides `trackDefinition.ts` and
`trackValidation.ts`. The remaining gate is a placeholder track and a visual
handoff, not the schema itself.

## Gate

Final track-specific art waits until all three exist:

1. A publishes a placeholder track B can load and drive.
2. A confirms the visual handoff: track id, mesh/reference frame, and how
   `sM`-based gates/surfaces map to visual modules.
3. A confirms the sky/time-of-day contract.

Until then B may build **modular, track-independent** assets: surfaces,
barriers, kerbs, gravel, grass, rocks, trees, signs, light poles, marshal
posts, grandstand modules, pit-building modules, and sky/time-of-day data.

## Track schema v1

A's schema is the source of truth. Key points for art:

- `kind`: `circuit` or `hillclimb`; `closed` is true for circuits and false for
  point-to-point stages.
- Centripetal Catmull-Rom spline, alpha = 0.5, sampled at
  `spline.sampleSpacingM` by `sampleTrackSpline`.
- Each control point has `positionM`, `widthM`, and `bankingRad`; width and
  banking are linear between points.
- Gates, surfaces, kerbs, walls, and racing-line points use `sM` along the
  sampled centreline; sectors reference gate ids. `pitLane` uses
  `entrySM`/`exitSM`.
- `TrackDefinition` also carries `schemaVersion`, `revision`, `name`,
  `boundsM`, and optional `pitLane`/`racingLine`.
- Do not replace this with a renderer-specific spline. B's meshes read the
  sampled result and A's `sM` zones.

## Corrected briefs

These are design references, not authoritative track data. A's spline and
dimensions win. Any layout SVG B draws is a reference image only; A may trace
or ignore it.

### Solaria GP

| Property | Target |
| --- | --- |
| Schema kind | `circuit` (`closed: true`) |
| Length | ~4.6 km (4-5 km range) |
| Corners | ~15 |
| Width | 12-15 m |
| Elevation change | ~18 m |
| Character | Flowing high-speed sections, two heavy braking zones, one long left-hander |
| Palette | Warm stone, dry grass, deep blue run-off, white/ochre kerbs |
| Landmarks | Start gantry, pit building, two grandstands, solar array on the infield |

The original 8.4 km figure was wrong. Solaria is a 4-5 km permanent circuit,
not an endurance-length layout.

### Northern Ridge

| Property | Target |
| --- | --- |
| Schema kind | `hillclimb` (`closed: false`) |
| Length | ~3.0 km |
| Corners | 14-16 |
| Width | 5.5-7.0 m |
| Elevation gain | ~240 m (about 8% average, 12% maximum grade) |
| Character | Narrow, technical, crests, blind tightening corners, limited run-off |
| Palette | Cold grey rock, dark conifers, moss, weathered guardrail, overcast light |
| Landmarks | Stone retaining walls, two hairpins, a short tunnel/avalanche gallery, summit marshal post |

Northern Ridge is not an 8.4 km circuit. It is a ~3 km point-to-point
`hillclimb`; A's gate list defines start/finish and split points. The road is
narrow, so barriers, verges, and sight lines must reflect that.

## Modular kit

All modules are in metres, Y-up, and authored at real scale. A module's pivot is
at its ground contact/centre unless A specifies otherwise.

| Kit | Modules | Budget per module |
| --- | --- | --- |
| Road surfaces | asphalt straight/curve, kerb, gutter, painted line, patch | surface texture, no per-module mesh bloat |
| Run-off | gravel bed, grass verge, paved run-off, tyre wall | prop |
| Barriers | guardrail 4 m, concrete block 2 m, armco post, catch fence 3 m | prop |
| Structures | grandstand bay, pit bay, marshal post, gantry leg, tunnel bay | structure <= 20k tris |
| Nature | conifer A/B, broadleaf, rock A/B/C, bush, grass clump | prop <= 3k tris |
| Signage | brake board, distance board, marshal flag point, sponsor-neutral panel | prop |
| Lighting | light pole, start-light gantry | structure |

No real-brand logos, real sponsor names, or recognizable copyrighted track
layouts. Sponsor panels stay fictional or blank.

## Surfaces and textures

| Material | Channels | Notes |
| --- | --- | --- |
| Asphalt | albedo, normal, ORM | tiling, 2048 px max, visible aggregate and repairs |
| Kerb | albedo, normal, ORM | painted blocks, worn edges |
| Gravel | albedo, normal, ORM | coarse, no photogrammetry sources |
| Grass | albedo, normal, ORM | dry/wet variants via tint, not duplicate sets |
| Concrete | albedo, normal, ORM | pit walls, blocks, tunnel |
| Metal | albedo, normal, ORM | guardrail, poles, gantry; no environment map baked in |
| Rubber | albedo, ORM | racing line, tyre marks |
| Paint | albedo, ORM | track lines, kerb paint, signs |

KTX2 only; albedo/emissive sRGB, normal/ORM linear. Track surface textures max
2048 px. Share materials across modules to keep draw calls and downloads down.

## Environment and sky

Sky/time-of-day presets are data, not a new runtime schema. B will provide
preset IDs and values only after A publishes the contract. Intended set:

- `solaria.dawn`, `solaria.day`, `solaria.dusk`
- `northern.overcast`, `northern.clearing`, `northern.dusk`

C1 does not create environment assets. A's envelope has an `environment` asset
kind, so presets can be added later without an envelope change. The preset
schema is still R5.

## Budgets and zones

- Track-specific art: 26 MB internal gate; AGENTS ceiling is 30 MB for the
  first-track download.
- First load (one car + track + shared audio/UI): 30 MB.
- Single track model: <= 1.5 MB.
- Props: <= 3k triangles and <= 4 draw calls each.
- Structures: <= 20k triangles.
- Zones: A's schema is `id`, `kind` (`track|car|ui|audio`), `assetKeys`, and
  optional `boundsM`. C1 ships `zones: []`; C7 adds track zones.

## C7 acceptance checklist

- [ ] A's placeholder track is available; schema v1 is already published.
- [ ] A confirms the visual track-id/mesh handoff and sky contract.
- [ ] Surfaces tile without visible seams at the specified widths.
- [ ] Modular props snap to A's placement data with no floating/clipping.
- [ ] Northern Ridge reads as a narrow ~3 km point-to-point stage.
- [ ] Solaria GP reads as a 4-5 km permanent circuit.
- [ ] Track + one car + shared audio/UI stays under 30 MB.
- [ ] No real brands, logos, or copied layouts.
