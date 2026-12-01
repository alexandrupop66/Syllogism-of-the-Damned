# Syllogism of the Damned — v0.4 QA report

## Final QA (frozen build, 01/12/2026)
Branch `feature/syllogism-kiro-v0.4`, based on commit `55bb3c8` (last pre-Kiro commit, 10/11/2026). First repository commit: 07/11/2026, 21:32 UTC. Engine blob `0ae9612334e535b0ccfa6bb3461324c613aadd16`, unchanged from the pre-Kiro base.

### Frozen file hashes (SHA-256)
| File | SHA-256 |
|---|---|
| index.html | 46E5808C12CEFA7D9DF1B6FFA81BCA3EB82D1FD23E74ACA0A1B9F2C27AC22719 |
| src/bureau.css | 95B2D0785079E772758C7E41270A5A12CE718773E7EEF155F448DDA57D6B48F9 |
| src/bureau-app.js | 6C46C490DC1EC78CA68B37EBBAFAF16A33EDF7831F488E4E12076A47DD2B6844 |
| src/bureau-engine.mjs | 386E05FEE46C897139A734926D7C80EBFE89733DFAE77B32948672E77171C17F |
| tests/bureau-engine.test.mjs | A78AE37A1E08A4CFCB3F40C9FE0279FF9DE67C4A49D407B0D06057EB76B1464F |
| tests/browser_cdp.mjs | F016A1A4B44EE0471151351E252C6A4AAF8E329B0AD6B22165C223036BB15C7C |
| tests/browser_v04.py | D1AFF34F8D5451055B6E7249DABD3AA4C1F3DE43E60BB8605ECE8B759F7ACC40 |
| package.json | A473020B18D9311219D95D23BDC954C54934BB4046039F9B62F4F24AEE7578EE |

### Results
| Check | Date | Result |
|---|---|---|
| `npm test` | 30/11/2026 | 58/58 pass |
| `npm run check` | 30/11/2026 | pass |
| Broken-CSS negative control (original harness) | 27/11/2026 | PASS: 3,302 checks, 538 expected visual failures detected, interception 4/4 |
| Full browser validation (original harness, 3 viewports) | 27/11/2026 | PASS: 3,286 checks, 0 failures |
| Pre-fix control (extended harness) | 30/11/2026 | FAIL, kept as diagnostic evidence: confirmed in-tray over Undo, Person Record overflow and caption overlap |
| **Final browser validation (extended harness)** | 30/11/2026 | **FAIL (official): 6,609 checks, 108 failures** |
| Manual validation of the main gameplay workflow in desktop Chrome: both cases through to release, including Undo | 01/12/2026 | Successful (developer-reported; not exhaustive manual testing) |

### Final validation by viewport
| Viewport | Checks | Failures | Notes |
|---|---|---|---|
| 1366×768 | 1,338 | 27 | no page scroll; caption gap 21.5 px |
| 1024×768 | 1,338 | 27 | no page scroll; two-line caption gap 9 px |
| 390×844 (emulated mobile viewport, touch emulation) | 1,161 | 0 | vertical scroll only; smallest target 44 px |
| 1536×695 (DPR 1.25) | 1,375 | 27 | page scrolls 51 px with pinned controls; Undo clear |
| 1366×800 | 1,338 | 27 | no page scroll |
| Reduced motion | 56 | 0 | no animations |

Per-scope subtotals sum to 6,606 (6,550 across the five viewports plus 56 for reduced motion); the log's official total is 6,609. The log does not itemise the remaining 3 checks. They are presumably run-level checks recorded outside the per-scope reports, but the log does not confirm this, so the discrepancy is documented as unresolved.

Across all viewports: all 30 configurations exercised with complete outcome, VOID, ledger, lamp and release coverage; no page errors; no aborted runs; 168 pointer targets per viewport hit-tested with 0 obstructed. All browser runs used headless Chrome driven over the DevTools Protocol; the mobile viewport is emulated.

All 108 failures are `[VIS:panel-overflow]` on the O3 rule row (5–8 px), accepted by the owner as cosmetic. The three layout defects found on 30/11/2026 (in-tray over Undo, Person Record overflow, door caption overlap) pass at every viewport.

Logs and screenshots are kept in a local evidence directory outside the repository (final run `final-validation-20261130-123905`, log SHA-256 52D784D3809C61458C0294F4C955DD87027E7045EB7B0D76532E4262763B36EC).

### Not verified
- Real-pointer drag-and-drop: drag-and-drop was exercised only with synthetic events and has not been verified with a real pointer.
- Physical mobile devices: mobile testing used an emulated viewport only.
- Browsers other than Chrome; screen readers; a deployed URL; a new-user playtest; reconciliation of the Puzzle 1 staff limitation.

## Historical report (10/11/2026, pre-Kiro, superseded)
The original report below is kept verbatim.

# Syllogism of the Damned — v0.4 local QA report

Date: 10/11/2026. Build: branch `feature/syllogism-bureaus-logic-v0.4` (source candidate, **not** Kiro-executed and **not** deployed).

## Reproducible checks

| Test | Observed |
| --- | --- |
| `npm test` in standalone v0.4 source | 23/23 PASS (new engine tests only) |
| `npm run check` | PASS (active v0.4 modules) |
| `python tests/browser_v04.py` | PASS at 1366×768, 1024×768, 390×844 |
| Desktop document scroll 1366×768 | None; `scrollWidth=1366`, `scrollHeight=768` |
| Desktop document scroll 1024×768 | None; `scrollWidth=1024`, `scrollHeight=768` |
| Mobile 390×844 | Width 390 (no horizontal overflow); height 1560 (vertical scrolling required) |

The browser harness starts Chromium via Playwright but **does not navigate to file:// or localhost**: those were blocked by the execution environment. It injects the exact HTML, CSS and JavaScript into an isolated page, removing only ES-module syntax to assemble the script. These are genuine DOM interactions and rendered screenshots, but not a deployed-browser validation.

## Browser flow covered
1. Initial DETAINED state visible.
2. Keyboard Enter selection and Escape cancellation.
3. Puzzle 1 valid one-swap change to PROVEN, Undo back to REFUSED, then submit to RELEASED.
4. Case 2 stays gated until Case 1 submitted successfully.
5. Case 2 contradiction: select CLERK/WITNESS swap, see CONTRADICTION, submit is rejected, Undo restores DETAINED.
6. Puzzle 2 solution: swap ESCAPEE/VISITOR, then CLERK/WITNESS; authorised proof and successful release.
7. Desktop native drag/drop; on mobile click/tap selection. Replay returns to Case 1.
8. No uncaught browser page errors observed in these scenarios.

## Limits / blockers
- Old v0.3 regression suite on combined GitHub branch is not re-executed in this workspace; its source was not modified.
- Responsive mobile experience requires vertical scrolling. New-user testing and screen-reader evaluation outstanding.
- The design uses original CSS illustration, not photorealistic artwork. It should not be confused with the two conceptual reference images.
- Puzzle 1's procedural staff limitation is documented as a provisional assumption to meet the approved outcome distribution; reconcile against the original full v0.4 rule table before final validation.
- No Kiro IDE/CLI activity was performed in this chat. `.kiro` files do **not** constitute evidence of Kiro use. Actual Kiro development and authentic logs remain required for eligibility.
- Public working URL, external device test, real GitHub branch checkout, full old-and-new test suite, final video and Devpost submission are all pending.
