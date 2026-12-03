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
Derived frames, atlases, portraits, backgrounds and paper-doll parts stay in
the production pack: they may be referenced dynamically and are not removed.

Validate without regenerating any character mappings:
`cd intention-tower-game && npm run test:assets`.
Do not run the full atlas generators merely to verify a packaging change;
they intentionally rebuild outputs and mappings.
