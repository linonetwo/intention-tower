# Pavlov tempo — real-browser acceptance, 2026-12-02

Result: **passed** using the latest production UI build, authoritative Rust MCP
core, and real Chromium pointer clicks. No state injection or refresh timing
shortcut was used. `report.json` records the snapshots, reward-learning events,
native media events and test outcome.

Reproduce from `intention-tower-game` with the core on 9222 and browser MCP on
9233:

```sh
EVIDENCE_DIR=../docs/playtest/pavlov-tempo node scripts/verify-browser-mcp.mjs --pavlov-tempo
```

The explicit flag runs only Pavlov, not unrelated level journeys. Commands and
simulation steps use the actual rendered buttons. Actor/target selection and
automatic command stepping are changed through real controls.

| Evidence | Result |
| --- | --- |
| Untrained fast cue, tick 21 | No learned edge; not won |
| Five fast-cue/food pairings, tick 127 | Weight 0.67232; five actual paired trials |
| Reinforcement dopamine expenditure | 0.05, 0.04, 0.032, 0.0256, 0.02048 |
| Independent fast cue, tick 147 | One independent response; not won; weight 0.537856 after unrewarded probe |
| First slow cue, tick 167 | 20-tick observation, quiet evidence 1/2 |
| Second slow cue, tick 179 | 12-tick completed observation, quiet evidence 2/2, Won |
| Slow learned edge | Absent; quiet evidence is stored separately, not represented as an invented edge |

The second slow window wins at its real closing tick. The runner stops stepping
when the victory dialog appears rather than clicking through or altering it.
The tutorial now explicitly explains fast 60/min, slow 40/min, 3–5 pairings and
20-step observation windows. After the independent fast response it displays
only the current slow-probe instruction, even when earlier command history has
expired; all of that instruction is readable without the old multi-step panel
covering the stage.

Selected real compositor screenshots:

- `learning-trained-graph.png`: learned edge plus prediction-error/dopamine log.
- `learning-slow-window-1.png`: compact slow-probe tutorial, visible stage, 1/2 evidence.
- `learning-slow-discrimination.png`: actual victory after the second window.

Audio evidence attaches listeners to genuine `Audio` elements; it neither mocks
playback nor changes success results. Both `/audio/metronome-fast.wav` and
`/audio/metronome-slow.wav` emitted unmuted `playing` events with readyState 4,
advanced playback time, and produced no media error. This verifies Chromium
decoding/playback, not a physical loudspeaker or sound-card output.

Local checks: latest `npm run build` passed (existing large-chunk warning only);
TutorialGuidePanel tests passed 11/11; final real-browser segment passed with no
uncaught browser errors. No CI was triggered.

The separate [all-level core journey](all-levels.json) reached `Won` in 21/21
levels. Its Pavlov route used three fast pairings, one independent response and
two quiet slow probes, ending at tick 117. This checks the configured level
objectives, not fidelity to all remaining Wiki scenarios.
