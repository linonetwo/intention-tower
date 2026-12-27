# Production-only image inputs

These eight reviewed inputs are deliberately outside Vite `public` and Tauri
`assets`, so they are kept for reproducibility without shipping in the game.
All paths below are relative to `gpt-image-2-pack/`:

| Input | Bytes |
| --- | ---: |
| paper-doll/source-v1.png | 1,267,225 |
| sprites/ensemble-source.png | 1,082,719 |
| sideview/researcher-sheet.png | 1,327,726 |
| sideview/student-male-sheet.png | 1,016,605 |
| sideview/teacher-sheet.png | 1,198,654 |
| sideview/animals/cat-sheet.png | 1,052,234 |
| sideview/animals/dog-sheet.png | 973,022 |
| sideview/animals/gosling-sheet.png | 932,299 |
| Total | 8,850,484 |

The production tools now read these paths. Runtime manifests use `sourceFile`
or `spriteSourceFile` repository provenance, not downloadable source URLs.
The production pack contains individual frames, side-view rooms and paper-doll
parts. To restore old URLs for a mod, run `bash scripts/export-legacy-art.sh
legacy-art.zip` from `intention-tower-game` and extract the ZIP into `public`.

Validate without regenerating any character mappings:
`cd intention-tower-game && npm run test:assets`.
Do not run the full atlas generators merely to verify a packaging change;
they intentionally rebuild outputs and mappings.
