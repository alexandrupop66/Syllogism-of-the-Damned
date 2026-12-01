# Syllogism of the Damned: The Bureau's Logic

In the Bureau of Impossible Affairs, innocence is irrelevant. Only proof matters.

Rewrite the rules. Change the deductions. Escape the Bureau.

---

Avery is on file. The Bureau has rules, the rules have premises, and the premises prove that Avery is DETAINED. No one decided this. Nobody can overrule it. The Bureau acts only on what it can prove.

You cannot argue with the Bureau. You can only change the words it reasons with, and watch an authoritative room recalculate Avery's fate in front of you.

**Kiroween 2026 · Costume Contest · Best Student Project: Costume Contest**
Submission deadline: 04/12/2026, 22:00 GMT. Version 0.4, frozen build accepted 01/12/2026.

## The mechanic: logic you can hold in your hand
The classification terms in the Bureau's rules are rubber stamps. Swap two stamps and their classification terms change places; the Bureau's deductions change with them.

After every swap a deterministic engine re-proves everything from the record and the rules. The deduction ledger lists each conclusion with the rule that produced it, and the steel exit door obeys only that proof:
- red lamps and REFUSED while detention is proven;
- amber and UNPROVEN when nothing decisive follows;
- CONTRADICTION when the Bureau proves two incompatible things;
- green and PROVEN when release is justified.

No animation, click or style can open the door. Only a valid deduction, followed by a successful submission, releases Avery. The horror is procedural: the room is perfectly reasonable, and that is the problem.

## How to play
- **Swap:** click or tap a stamp, then another. On desktop you can drag one stamp onto another. With a keyboard, focus a stamp and press Enter or Space; Escape cancels.
- **Read the ledger:** facts on record, each inference, and the current finding.
- **Submit:** succeeds only when release is proven. The door then opens and the next case unlocks.
- **Undo / Reset case:** always available until a case is released. A contradiction blocks release, never editing.

## The cases
### Case 1: Form L-12
The record states: **AVERY IS CLASSED APPLICANT.**

| Rule | Text |
|---|---|
| R1 | Every person classed *[stamp]* is classed DETAINED. |
| R2 | Every person classed *[stamp]* is classed ESCORTED. |
| SR | Every person classed ESCORTED is classed AUTHORISED. |

A spare stamp waits in the in-tray. The form carries a printed staff limitation: R1 may not target CLERK. If it does, the whole form is void and no rule on it may be relied on.

6 possible arrangements: 2 detain, 3 prove nothing (two of them void forms), 1 proves release.

### Case 2: Form R-27 and Standing Order 7
The record states two classes: **ESCAPEE** and **WITNESS**.

| Rule | Text |
|---|---|
| O1 | Every person classed *[stamp]* is classed FUGITIVE. |
| F | Every person classed FUGITIVE is classed DETAINED. |
| O3 | Every person classed *[stamp]* is classed *[stamp]*. |
| C | Every person classed CLERK is classed AUTHORISED. |
| Order 7 | No person classed DETAINED is classed AUTHORISED. |

24 possible arrangements: 10 detain, 10 prove nothing, 2 are contradictions, 2 prove release. Proving AUTHORISED is not enough; the Bureau must also fail to prove DETAINED, or Order 7 seals the door.

<details><summary>Solutions (spoilers)</summary>

- Case 1: swap APPLICANT and VISITOR.
- Case 2: O1 must stop naming one of Avery's classes, and O3 must turn one of Avery's classes into CLERK. One route: swap ESCAPEE and VISITOR, then CLERK and WITNESS. A second arrangement also works.
</details>

## Run it
No installation and no dependencies. Serve the repository root over HTTP; `file://` will not work because the game uses ES modules.

    python -m http.server 4173
    # open http://localhost:4173/

Tests need Node.js 20 or later:

    npm test        # 58 unit tests, Node's built-in runner
    npm run check   # syntax check of the active modules

## How it is built
- `src/bureau-engine.mjs`: the only authority on deduction, outcomes, Undo and submission. Pure, deterministic, no randomness.
- `src/bureau-app.js`: rendering and input (click, drag, keyboard). It never decides an outcome.
- `index.html` and `src/bureau.css`: the Bureau room, drawn entirely in original HTML and CSS.
- `tests/bureau-engine.test.mjs`: exhaustive tests over all 30 configurations.
- `tests/browser_cdp.mjs`: dependency-free browser validation over the Chrome DevTools Protocol.

No runtime AI, accounts, servers, analytics or external requests. Modules from earlier versions (`src/engine.mjs`, `src/app.js`, `src/metamorphosis.mjs`, `src/architecture.mjs`) remain for history and are not loaded.

## Timeline and how Kiro was used
The first Git commit in this repository is dated 07/11/2026 (21:32 UTC), after the competition start of 30/10/2026, 16:00 GMT. Git dates are recorded by the committing machine.

The v0.4 base (two-case engine, first version of the page, `.kiro` specs and steering) was built before Kiro was involved; its last commit is dated 10/11/2026. Kiro then worked on it in the Kiro IDE, on the branch `feature/syllogism-kiro-v0.4`, guided by those specs and steering files. The deduction engine was deliberately left unchanged.

| Date | Kiro's contribution |
|---|---|
| 26/11/2026 | Read the specs and code; ran the baseline tests; enumerated all 30 configurations against the spec and flagged the unresolved Puzzle 1 staff-limitation assumption. Fixed six interface problems: kept focus, two-line status with a single live region, SWAPPED/UNDONE/REFUSED feedback derived from the actual state change, door lamps and refusal shake, VOID stamps, ledger highlighting and change summary. Added 4 engine regression tests and wrote the dependency-free Chrome DevTools Protocol browser harness. |
| 26–27/11/2026 | Visual audit of browser screenshots; patched VOID-stamp overlap, ledger overflow, door caption, touch targets, tap highlight and the release label. Diagnosed a CSS block lost in an editor write and prepared its restoration, which the developer ran. Hardened the harness (coverage assertions, hash checks, a broken-CSS negative control); negative control PASS and full validation PASS. |
| 30/11/2026 | Prepared a manual test session. The developer's test found layout defects on a 1536×695 laptop window; Kiro traced them to exact CSS rules, extended the harness to measure them, ran a pre-fix control confirming them, and applied the CSS correction: compact desktop layout up to 900 px tall, a scrolling layout with pinned controls below 768 px, and door-caption clearance. Ran the final validation (see Results). |
| 01/12/2026 | The developer validated the main gameplay workflow manually and accepted the build; Kiro recorded the frozen build manifest. |

Kiro's editor writes occasionally failed to reach the disk; affected changes were applied with guarded PowerShell commands that checked SHA-256 hashes before and after each write, some of them run by the developer outside Kiro. No Kiro hooks were used.

## Results
- **Manual validation (01/12/2026):** successful validation of the main gameplay workflow in desktop Chrome, covering both cases through to release, including Undo. This was not exhaustive manual testing.
- **Unit tests:** 58/58 pass; syntax check passes.
- **Automated browser validation (30/11/2026):** 1366×768, 1024×768, 390×844, 1536×695 (125% scaling) and 1366×800, plus reduced motion. All 30 configurations at every size; no page errors; no obstructed controls; no page scroll at 1366×768, 1024×768 or 1366×800.
- **Official automated verdict: FAIL** — 6,609 checks, 108 failures, all one accepted cosmetic issue (below).

Details: `docs/QA_REPORT_v0.4.md`.

## Known limitations (accepted)
- In Case 2, O3's second stamp extends a few pixels past its row border on desktop. It stays readable and usable, and accounts for every automated failure.
- Minor stamp-positioning imperfections.
- On mobile the status message sits below the board.
- The Puzzle 1 staff limitation is a documented design assumption, not reconciled with an original full rule table.
- Tested in Chrome only; not tested on a real phone or with a screen reader.

## Credits and licence
- Design and development: Alexandru-Cristian Pop. Development assistance: Kiro, as described above.
- Code: MIT licence, see `LICENSE`.
- Assets: none. All visuals are original HTML/CSS, using the system fonts Courier New and Georgia and standard Unicode symbols (▤ ✥ ♙ ⇄). No images, audio, web fonts or third-party libraries. Concept mock-ups used as visual references are not distributed.