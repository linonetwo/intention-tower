# Trigger narrative duel: lower reward city

The base room (`narrative_board`) reuses the existing production `trigger-addiction` side-view room at its original 1536×1024 geometry, floor y=753. No new base art was requested.

## Submitted lower-room prompt

Requested via the installed `proxy-imagegen` Bash workflow (`gpt-image-2`) on 2026-12-03. Only the lower room was requested.

```text
Use case: stylized-concept. Production background plate for a 2D side-scrolling paper-doll game, landscape 1536x1024. A reward city inside a miniature fantasy tabletop board game: pale mint enamel and mellow gilt checker-trimmed arcades, repeated story-token medallions incorporated into arch keystones. Warm ivory stone, luminous daylight, crisp hand-painted storybook illustration with restrained ink outlines. Strict straight-on side elevation, like a horizontal theater set. Compose for four-head-tall characters occupying about one third of the picture height, but DO NOT paint any characters. Keep the middle half spacious, quiet and bright; move richer architectural ornament to the sides. One uninterrupted, perfectly horizontal walkable platform across the whole frame with a clearly identifiable continuous top edge at approximately 80 percent image height; its front face fills the bottom fifth. No perspective path receding into the middle, no steps in the playable plane. No people, creatures, statues shaped like people, freestanding pawns, text, lettering, numbers, HUD, icons, interface, watermark, or border.
```

## Production record

`narrative_game` maps to `sideview/rooms/narrative-game.webp`, not an existing-art alias. The generated PNG and shipped WebP were both inspected: no characters, text, or interface elements are painted into the room. The center is clear for the live rig.

Both images are 1536×1024. The front platform lip begins at y=785 (the bright horizontal band spans rows 785–788), distinct from the back wall/floor seam. `floorY=785` uses the observed lip rather than the requested 80% estimate. The WebP was encoded at quality 0.90 without resizing; only the WebP is shipped.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| [Native PNG (art source only)](source/narrative-game.png) | 2,291,467 | `baed148edab8689fa450c2db725fe8002b5e07b2b2a4ff1ccd8b9952fc9a9dc4` |
| Production WebP | 251,468 | `74498f81ba82a0f115cdde81b4a2383021a2c6f2c1745ff7e358b29bf2fded89` |
