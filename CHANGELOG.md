# Release history

## v0.4 frozen build (01/12/2026) · Kiro-assisted refinement, accepted
- Kiro session on `feature/syllogism-kiro-v0.4` (26/11–01/12/2026). Deduction engine unchanged.
- Interface: kept focus, two-line status with a single live region, state-derived SWAPPED/UNDONE/REFUSED feedback, door lamps and refusal shake, VOID stamps, ledger highlight and change summary, "APPROVED / CASE CLOSED".
- Layout: compact desktop layout extended to 900 px height; scrolling layout with pinned controls below 768 px; door caption clearance at all desktop widths.
- Tests: 4 engine regression tests (58 total); new dependency-free Chrome DevTools Protocol browser harness.
- Validation: successful manual validation of the main gameplay workflow in desktop Chrome (01/12/2026); official automated verdict FAIL (108 failures, all the accepted O3 cosmetic overflow). See `docs/QA_REPORT_v0.4.md`.
- Not committed, pushed, deployed or submitted at the time of freezing.

## v0.4 (10/11/2026) · Development candidate on separate branch
- Replaced the browser entry point with The Bureau's Logic: live person record, swappable rules, deduction ledger, and reactive door.
- Added two deterministic cases with 6 and 24 permutations, including explicit contradiction handling, Undo, and a gated second case.
- Added 23 tests for the new rule engine and isolated Chromium browser interactions at three viewport sizes.
- CSS-based original room is functional but less photorealistic than the provided reference images. Visual polish remains open.
- Documented provisional staff limitation for Puzzle 1, and requirement to reconcile it with the full original v0.4 table.
- Verified branch separation from v0.3. No deployment, merge, Devpost submission or actual Kiro execution performed.

## v0.3 (08/11/2026) · Preserved candidate
- One named form, 32 pieces and a NOT word-transfer puzzle; 31 previously reported unit tests.
- Preserved as the independent branch `feature/syllogism-impossible-rule-v0.3`.

## v0.2 (07/11/2026) · Preserved candidate
- Form controls become puzzle cards; 18 reported unit tests.

## v0.1 (07/11/2026) · Preserved baseline
- First playable four-act experience; 15 reported tests.
