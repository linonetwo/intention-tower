# Hines self-experiment — 2026-12-02

Verified against a freshly built local Rust MCP server and production frontend in real Playwright Chromium. All gameplay used actual UI buttons in the two browser journeys; snapshots and the DOM motion observer were read-only. No world injection, mid-journey reload, mocked action, or CI was used.

## Results

- Production frontend build passed (`pnpm build`; existing large-chunk warning only).
- Nonincremental Rust test-server build passed (`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0`, `-j2`).
- Full MCP suite: **21/21**, see `mcp/all-levels.json`.
- Water exhaustion: **2/2**, see `mcp/exhaustion.json`. Ten baseline consumptions lose at tick173; exhausting subject water while completing the required route and then using Hines's independent sample wins at tick187.
- Chinese and English real-browser routes: **passed**, with no uncaught browser errors. See each language's `report.json` for the complete stage graphs, action receipts, inventory, needs, visible feedback and DOM motion timestamps.

## Paired causal evidence

Both browser runs follow the same actual sequence:

| Stage | Tick | Physical evidence | Status |
| --- | ---: | --- | --- |
| Subject refuses wet bread | 3 | Wet inventory retained; real Decline receipt | InProgress |
| Subject eats dried food | 6 | Dry food 1→0; hunger relieved | InProgress |
| Subject drinks after refusal and persuasion | 17 | Shared water 10→9; thirst 0.56→0.16 | InProgress |
| Hines stamps himself | 18 | Own fear 0.80; own poison belief and graph | InProgress |
| Hines actually drinks | 20 | Independent sample 1→0; thirst 0.80→0.40 | InProgress |
| Hines subsequently regurgitates | 22 | Receipt links his tick20 drink; thirst 0.43→0.83 | Won |

Fear remains 0.80 during and after self-drinking. Subject water stays at9 through the self-experiment; regurgitation does not restore the independent sample. The real actor DOM reports `drink → idle → vomit` in both languages. These observations establish presentation timing, while the Rust physical receipts establish actual consumption and later bodily loss.

The persistent `outcome-body-receipt` reads “希恩斯吐出了第 20 刻喝下的希恩斯的水样，没能留住水分。口渴 0.43 → 0.83” and “Hines vomited up what they drank at tick 20 (Hines's Water Sample). Thirst rose from 0.43 to 0.83.”

## Selected screenshots

- `zh-CN/subject-complete-not-won.png`: completed subject experiment without victory.
- `zh-CN/hines-stamped-graph.png`: Hines's own belief, fear and bodily-action graph.
- `zh-CN/hines-vomited.png`: Chinese final physical receipt.
- `en/hines-vomited.png`: English final physical receipt.

Redundant intermediate screenshots were omitted from the final evidence set. Old water-bread and Pavlov reports were not changed. Local services were shut down after verification; production `dist` is retained for inspection.

## Reproduction

From `intention-tower-game`, with the local Rust server on9222 and the existing real-browser MCP adapter on9233:

```sh
EVIDENCE_DIR=../docs/playtest/hines-self-experiment/mcp node scripts/verify-all-levels-mcp.mjs
EVIDENCE_DIR=../docs/playtest/hines-self-experiment/mcp node scripts/verify-water-exhaustion-mcp.mjs
UI_LANGUAGE=zh-CN EVIDENCE_DIR=../docs/playtest/hines-self-experiment/zh-CN node scripts/verify-browser-mcp.mjs --hines-self-experiment
UI_LANGUAGE=en EVIDENCE_DIR=../docs/playtest/hines-self-experiment/en node scripts/verify-browser-mcp.mjs --hines-self-experiment
```
