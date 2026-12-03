# Track and environment art

C1 builds no track art. Workstream A owns the track spline, elevation,
collision surface, checkpoint/sector data, and the track-data schema. B owns
the modular visual kit and environment art that reads from A's data.

## Gate

Final track-specific art waits until all three exist:

1. A publishes the track-data schema.
2. A publishes a placeholder track B can load and drive.
3. A confirms the units, origin, forward axis, and zone contract.

Until then B may build only **modular, track-independent** assets: surfaces,
barriers, kerbs, gravel, grass, rocks, trees, signs, light poles, marshal
posts, grandstand modules, pit-building modules, and sky/time-of-day data.
This avoids rework when A's spline and widths land.

## Corrected briefs

These are design references, not authoritative track data. A's spline and
dimensions win. Any layout SVG B draws is a reference image only; A may trace
or ignore it.

### Solaria GP

| Property | Target |
| --- | --- |
| Type | Permanent circuit |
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
| Type | Point-to-point mountain stage |
| Length | ~3.0 km |
| Corners | 14-16 |
| Width | 5.5-7.0 m |
| Elevation gain | ~240 m (about 8% average, 12% maximum grade) |
| Character | Narrow, technical, crests, blind tightening corners, limited run-off |
| Palette | Cold grey rock, dark conifers, moss, weathered guardrail, overcast light |
| Landmarks | Stone retaining walls, two hairpins, a short tunnel/avalanche gallery, summit marshal post |

Northern Ridge is not an 8.4 km circuit. It is a ~3 km point-to-point hill
stage; lap logic does not apply until A defines the stage start/finish contract.
The road is narrow, so barriers, verges, and sight lines must reflect that.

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

C1 does not create environment assets. `meta.environment` exists so the
manifest can carry them later without an envelope change.

## Budgets and zones

- Track-specific art: 26 MB internal gate; AGENTS ceiling is 30 MB for the
  first-track download.
- First load (one car + track + shared audio/UI): 30 MB.
- Single track model: <= 1.5 MB.
- Props: <= 3k triangles and <= 4 draw calls each.
- Structures: <= 20k triangles.
- Zones: `zones: []` until A's zone schema is confirmed. B's current zone shape
  is documented in [ASSET_MANIFEST.md](./ASSET_MANIFEST.md) as provisional.

## C7 acceptance checklist

- [ ] A's track schema and placeholder track are available.
- [ ] Units, origin, forward axis, and zone contract are confirmed.
- [ ] Surfaces tile without visible seams at the specified widths.
- [ ] Modular props snap to A's placement data with no floating/clipping.
- [ ] Northern Ridge reads as a narrow ~3 km point-to-point stage.
- [ ] Solaria GP reads as a 4-5 km permanent circuit.
- [ ] Track + one car + shared audio/UI stays under 30 MB.
- [ ] No real brands, logos, or copied layouts.
