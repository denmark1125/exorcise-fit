# Rep Insights — Requirements

Feature: workout report shows depth trend, tempo and left-right balance after a squat set.
All computation is on-device; nothing extra is stored or sent anywhere.
Validity rules, thresholds and rep counting are **not changed**.

## Requirement 1 — Per-rep record (RepCounter)

When RepCounter counts a valid rep, in addition to the existing `repList` entry it must store:

| Field | Meaning |
|---|---|
| `depth` | `minDepthRatio` for this rep (smaller = deeper) |
| `downMs` | ms from leaving standing to reaching the bottom (Descending → AtBottom) |
| `upMs` | ms from leaving the bottom back to standing (AtBottom/Ascending → Idle) |
| `asymmetry` | peak `|leftDepthRatio − rightDepthRatio|` during this rep (already tracked as `maxLegDivergence`) |

Invalid reps are not recorded.
No new localStorage keys; the data lives only in memory and is used by the report.

## Requirement 2 — Pure analysis module

A new file `rep-insights.js` exports `summarize(records)`.

**Input** `records`: the `repList` after the set (or any array of `{ depth, downMs, upMs, asymmetry }`).
**Output**: `{ reps, depthTrend, tempo, balance }`.

### depthTrend
- Needs at least 6 reps; if fewer, `depthTrend = 'too-few'`.
- Compare the mean `depth` of the first third of reps to the mean depth of the last third.
- If the last-third average is at least 5% lower than the first-third average: `'improving'`.
- If the first-third average is at least 5% lower: `'declining'`.
- Otherwise: `'steady'`.

### tempo
- Median `downMs` and median `upMs` over the whole set.
- If the median `downMs` plus the median `upMs` is under 1000 ms: `rushed: true`. Otherwise `false` (the same rule as design.md and `rep-insights.js`).

### balance
- Median `asymmetry` over the whole set.
- `'even'` when the median is below `BALANCE_EVEN_THRESHOLD`.
- `'slightly-uneven'` when below `BALANCE_UNEVEN_THRESHOLD`.
- `'uneven'` otherwise.
- Thresholds live in `snack-constants.js` as `BALANCE_EVEN_THRESHOLD = 0.06` and `BALANCE_UNEVEN_THRESHOLD = 0.12`.

## Requirement 3 — Report screen (snack-screens.js)

After the existing stats, show up to 3 insight lines in the workout report.
Lines are plain sentences from `messages.js` (English + zh-TW).
Voice and tone rules: no medical words, no injury language, no blame; encourage and describe.

## Requirement 4 — Single-player only

The Palanquin Duet report is not changed. `summarize([])` returns empty-safe output.

## Requirement 5 — Privacy and storage

All insight data lives in memory only during a session. It is not written to localStorage.
It is included in `app.results.report`, which stays in memory and is not persisted.
