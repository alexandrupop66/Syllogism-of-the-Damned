# Kiro execution tasks — v0.4

Status as of 01/12/2026: [x] done with evidence, [~] partly done, [ ] open. Original task wording is unchanged.

- [x] Open `feature/syllogism-bureaus-logic-v0.4` in Kiro IDE/CLI and read `requirements.md`, `design.md`, this task list and existing v0.3 implementation. Done: Kiro IDE from 26/11/2026, on `feature/syllogism-kiro-v0.4`, branched from this v0.4 head.
- [x] Have Kiro assess and materially improve the v0.4 HTML/CSS/JS on the branch, using the supplied screenshots as visual targets. Record authentic Kiro session details and code diff. Done 26/11–30/11/2026; deduction engine unchanged; diffs and hashes recorded in the local evidence directory.
- [ ] Reconcile the explicit Puzzle 1 staff limitation with the original approved 30-case table; do not silently change deductive semantics. Open: still a documented design assumption.
- [x] Execute unit/negative/edge checks, and browser workflows at 1366x768, 1024x768 and mobile; capture evidence on the exact version to be delivered. Done: 58 unit tests; CDP harness at four desktop viewports plus an emulated 390x844 mobile viewport and reduced motion; no physical mobile device; official verdict FAIL (accepted O3 cosmetic overflow).
- [~] Test click, drag/drop, keyboard, Undo, reset, submit gating and contradiction recovery. Compare with baseline and preserve screenshots of real renders. Partly: click, keyboard, Undo, reset, submit gating and contradiction recovery exercised by the CDP harness; main gameplay workflow validated manually in desktop Chrome on 01/12/2026; drag/drop exercised with synthetic events only, real-pointer drag/drop not verified.
- [~] Run a new-user test without giving away the solution. Polish visuals and accessible affordances. Partly: visual polish done; new-user test not done.
- [~] Verify GitHub source, license, `.kiro`, README, deployed URL (only after deployment approval), public video below 3 minutes and authentic Kiro write-up. Partly: licence and README prepared; commit, push, deployed URL and video outstanding.

Do not check any box merely because a .kiro file exists. Never alter v0.3, main or deploy without explicit approval.
