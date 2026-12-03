# Trigger narrative duel — final production acceptance

Production entry: `index-DR9KcGSd.js`. Local Rust test server and real Chromium, production frontend; no world-state injection. Rust build used incremental off, debug info off, two Cargo jobs. The final camera/identity-only UI revision reran both screens without repeating the unchanged 21-level core suite.

- Full MCP route: **21/21 passed**, once against final Rust.
- Desktop English: **1440×900**, narrow Chinese: **390×844**. Both passed in **6 ticks**, **4 command clicks + 2 visible single-step clicks**.
- Actual sequence: present story token → guard stays on duty → cast game meme → present the same token again → guard chooses games and enters the lower narrative → remove base piece.
- Player remained in `base-board` at `(280,300)`. The guard's stack preserved its base position `(405,300)` while its live character moved to `game-story` at `(1200,300)`.
- Base marker changed `awake → absent → removed`. Absent body used all ten decoded paper-doll parts; removed marker had no body rig. Real view buttons changed only the camera: actor stayed `player-agent`, target stayed `enemy-target`, while `viewActorId` became `enemy-target` in the lower room. Lower observation exposed no movement/posture/wardrobe controls, and tutorial text remained exactly unchanged at step 3/4.
- Outfit persistence was cleared before each fresh page. The player used `student-girl/student`, the guard `teacher/teal`; both head and torso decoded source URLs were distinct. The revised screenshots visibly show separate identities.
- Both backgrounds decoded at **1536×1024**: `trigger-addiction.png` (authored floor 753), `narrative-game.webp` (floor 785). Measured projected floors and selected character feet aligned within **0.02 CSS px** on both screens.
- Final actual click produced health zero, an authoritative erase receipt, all three objectives, and Won. The visible English and Chinese outcome dialogs both displayed **1.00 → 0.00**, not merely a JSON assertion.
- Browser errors: none recorded. Three screenshots were opened and visually inspected; the lower image is the formal mint/gold arcade, not a placeholder.

`report.json` contains compact stage evidence and the 21-level summary. Representative screenshots: [base board](desktop-base-absent-guard.png), [lower story on mobile](narrow-guard-lower-story.png), [erasure receipt](desktop-board-erased-result.png). See the [Windows demo](../windows.md) to play the same build.
