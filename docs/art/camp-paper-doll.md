# Qin-era camp paper dolls

One GPT Image 2 transparent atlas generated through the authorized `proxy-imagegen` skill. The delivered source is 1254×1254 (the prompt requested 1536); the original bitmap is retained without alteration. No second generation, painted replacement, modern uniform, weapon, or combat illustration was used.

## Runtime identities

| Character | Head and outfit ID | Visual identity |
| --- | --- | --- |
| chen-sheng | camp-chen | Moustache, topknot, earth-brown cross-collar tunic |
| wu-guang | camp-wu | Indigo headwrap, indigo tunic |
| soldier-1 | camp-ochre | Young topknot, ochre tunic |
| soldier-2 | camp-sage | Linen headwrap, sage-gray tunic |
| soldier-3 | camp-clay | Graying topknot and beard, clay-red tunic |

All short and `it:entity/` aliases resolve to the same identity. Portraits use the corresponding generated head. Each outfit has independent torso, upper sleeve, forearm/hand, thigh and shin/shoe textures. Five heads plus 25 clothing parts add 30 textures to the existing 20. Texture sizes are the unchanged skeleton dimensions at 3× resolution; joint geometry and animation are unchanged. Both locales provide `scene.outfit.camp-*` selection labels.

## Sources and deterministic regeneration

- Prompt: `docs/art/camp-paper-doll-prompt.md`.
- Original image: `docs/art/source/gpt-image-2-pack/paper-doll/camp-v1.png`.
- Hashes, crop rectangles and geometry: `intention-tower-game/public/mods/gpt-image-2-pack/paper-doll/camp-provenance.json`.
- Run from `intention-tower-game`: `node scripts/build-camp-paper-doll.mjs`.
- Identity source: `scripts/lib/camp-identities.mjs`. Both original atlas and whole-body fallback rebuilders reapply it, so ordinary regeneration cannot replace the camp clothing with modern school uniforms.
- Shared extraction in `scripts/lib/paper-doll-parts.mjs` preserves the original largest-connected-alpha component and antialiased resizing algorithm. Unequal source rows use manually reviewed bounds, not guessed equal cells.

## Visual fit evidence

`camp-paper-doll-poses.png` shows the actual production `CharacterRig` and `sampleCharacterPose` rendered by headless Chromium: five identities × standing, walking, sitting, speaking, observing, refusal (`camp-decline`) and report (`hand-to-heart`). All 350 image instances decoded. This is a component pose-fit check, not a claim of full gameplay acceptance.

Review found a genuine waist seam missed in the first visual pass: Chen's standing hip at local y=102.908 had alpha gaps on row 101, including x100–102 and x106–109. The shared torso image previously ended exactly at the hip. `CharacterRig` now extends its lower edge by one existing joint-overlap amount (4 skeleton units), keeping the top, joints and foot placement unchanged. This applies to every outfit. The same sampled row is now continuously opaque across x88–112; the 35-pose central-waist alpha check and 4× transparent zoom are saved in `camp-pose-fit.json` and `camp-hip-alpha.png`. Original and derived asset bytes/hashes did not change. A frontend rebuild is required for the geometry correction.

Regenerate the inspection with `PLAYWRIGHT_MODULE=<installed-playwright-module> node scripts/inspect-camp-paper-doll.mjs`; it uses the existing installed Vite/esbuild and Playwright, without installing dependencies or changing cache paths. Run `node scripts/verify-production-assets.mjs` for source hashes, alpha padding, dimensions, unique part textures, mappings and provenance checks.
