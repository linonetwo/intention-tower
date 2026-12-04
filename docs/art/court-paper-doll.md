# Court ceremonial paper dolls

One original transparent 1254×1254 GPT Image 2 atlas was generated through the authorized `proxy-imagegen` skill. It contains twelve isolated parts: two distinct capped heads and each outfit's torso, upper sleeve, forearm/hand, thigh and shin/shoe. The clothing is stylized pre-imperial Chinese court attire, not an archaeological reconstruction. No European crown, modern uniform, armor or weapon is used.

- `king` / `it:entity/king`: `court-royal` head and outfit, dark flat guan cap, black beard, cinnabar crossed-lapel garment with restrained ochre trim.
- `minister` / `it:entity/minister`: `court-minister` head and outfit, narrow upright cap, gray beard, slate-jade court garment and dark sash.
- Both outfits are selectable and interchangeable through the existing wardrobe; the character's head remains fixed. English and Chinese `scene.outfit.court-royal` / `scene.outfit.court-minister` labels are provided. Portraits use the actual corresponding generated head.

## Shared deterministic tooling

Original source: `docs/art/source/gpt-image-2-pack/paper-doll/court-v1.png`; exact prompt: `docs/art/court-paper-doll-prompt.md`. Each derived PNG and the source hash, reviewed cell rectangles, model/generator and canonical geometry are recorded in `public/mods/gpt-image-2-pack/paper-doll/court-provenance.json`.

From `intention-tower-game`, run:

```sh
node scripts/build-camp-paper-doll.mjs --court
node scripts/verify-production-assets.mjs
PLAYWRIGHT_MODULE=<installed-playwright-module> node scripts/inspect-camp-paper-doll.mjs --court
```

The existing camp builder and pose inspector now accept a court configuration rather than duplicating extraction or rendering scripts. Shared `camp-identities.mjs` registers both historical families. The original atlas and fallback regeneration scripts reapply court identities. No runtime rig geometry was changed for this atlas; the previously corrected shared hem overlap is retained.

## Fit inspection

`court-paper-doll-poses.png` is actual production `CharacterRig` / `sampleCharacterPose` rendering in real Chromium, with four columns: king, minister, king wearing minister's outfit, minister wearing royal outfit. Four rows cover standing, sitting, `hand-to-heart` (keep ceremony), and `shade-rest` (rest in shade). All 160 part-image instances decoded, and all sixteen central waist alpha checks passed (`court-pose-fit.json`). The 4× transparent hip crop is `court-hip-alpha.png`.

The montage was opened and visually inspected: distinct face/cap silhouettes remain readable, sleeves and legs articulate without obvious cuts, and clothing exchange keeps each head and pose intact. This verifies sampled component fit, not full gameplay progression or a historical-accuracy claim. Final production gameplay screenshots remain the integration owner's responsibility.

## Stationary rest bench

`court-bench-prompt.md` and `source/gpt-image-2-pack/court-rest-bench.png` preserve one original proxy-imagegen/GPT Image 2 wooden bench. `node scripts/build-court-bench.mjs` crops its connected alpha silhouette and fits it into compact single-person proportions (288×132); it does not paint a substitute. Source/derived hashes and reviewed seat/ground rows are in `sideview/props/court-rest-bench.json` beside the PNG.

`GameScene` renders `scene-court-rest-bench` only in `face-saving` and the actual `shaded-walk` item's room. X follows the item, not the minister; feet project onto the supporting platform below the item. The seat is eight canonical units below the seated hip, overlapping the opaque underside of the padded thigh texture (the full texture rectangle extends eleven units, so its bounding-box bottom is not the painted body surface). It remains behind the character, has `pointer-events:none`, and never uses the character-attached chair slot. Data attributes expose world X/Y, projected seat and ground. The montage now includes 16 bench images alongside 160 body parts.

Local scene tests confirm fixed marker position despite minister movement, absence in other rooms/levels, and no pointer interception. Type checking and production asset hash/geometry verification pass. Production frontend rebuild and the existing court browser journey are required for final full-scene acceptance.
