# Rep Insights — Design

## Modules

### rep-insights.js (new, pure)
Pure function module; no DOM, no randomness, no clock reads.

```
summarize(records: RepRecord[]) → SummaryResult
```

```ts
type RepRecord = {
  depth:      number;   // minDepthRatio; finite > 0
  downMs:     number;   // ms; finite >= 0
  upMs:       number;   // ms; finite >= 0
  asymmetry:  number;   // maxLegDivergence; finite >= 0
};

type SummaryResult = {
  reps:       number;
  depthTrend: 'improving' | 'declining' | 'steady' | 'too-few';
  tempo:      { medianDownMs: number; medianUpMs: number; rushed: boolean };
  balance:    'even' | 'slightly-uneven' | 'uneven';
};
```

**Helper — `median(xs)`**: sort ascending, return the middle element (lower of two middle values for even length). Returns 0 for an empty array.

**Helper — `finite(x)`**: returns `Number.isFinite(x)` and `x >= 0` — used to discard NaN/Infinity/negative values before computing stats. Records with any non-finite field are silently ignored for the statistic that uses that field.

**depthTrend**: split the records (using only finite `depth` values) into three thirds by index. Fewer than 6 valid → `'too-few'`. Compare mean of `depth[0 … floor(n/3)-1]` versus `depth[ceil(2n/3) … n-1]`. Deeper = lower depth value; "improving" means the last third's mean is at least 5% lower (last/first ≤ 0.95).

**tempo**: compute medians of `downMs` and `upMs` (over finite values). `rushed = (medianDown + medianUp) < 1000`.

**balance**: median of `asymmetry` (over finite values). Compare to `BALANCE_EVEN_THRESHOLD` and `BALANCE_UNEVEN_THRESHOLD` from `snack-constants.js`.

### rep-counter.js (small additions only)
- Add `atBottomTimestampMs` to `_state` (set when transitioning to `atBottom` or immediately at the AtBottom→ascending jump).
- In `_validateAndRecord`, append the four new fields to the existing `repList.push`. **No validity condition changes.**

### snack-app.js (small addition at finish time)
- After `app.runner` runs but before `app.report` is finalized, call `summarize(SquatDetector.repList)` and store the result as `app.results.report.insights`.

### snack-screens.js (HTML addition)
- After `<div class="report-small">` and before `report-today`, render `<div class="report-insights">` with up to 3 `<p>` lines.

### messages.js and messages-zh.js
Add builders and catalogue entries for insight lines. All entries respect the ≤ 28-char segment rule.

---

## Correctness Properties

### P1 — Determinism
`summarize(records)` is a pure function; same input always gives the same output.

**Test**: call it twice with the same frozen array; results must be `===`-equal (use `JSON.stringify`).

### P2 — Left-right mirror symmetry
Swapping `asymmetry` with its own value (or flipping left/right labels) does not change `balance`, because `balance` is based on `asymmetry = |left − right|`, which is symmetric.

**Test**: property test — for any `asymmetry` value, `balance` from records `[a]` equals `balance` from records `[{ …, asymmetry: a }]` after reassigning `asymmetry` as `|right − left|`. Because the magnitude is the same, the results must be identical.

**Mutation check (a)**: Replace `asymmetry` in `balance` with only the left side (not the absolute value). P2 property test must go red.

### P3 — Order-independence of tempo and balance
Shuffling the records in any order does not change `tempo` or `balance` (both use median).

**Test**: fast-check: for any array of records, shuffled output must have the same `tempo` and `balance` as the original.

### P4 — Monotone depth trend
If every rep in the last third has a strictly lower `depth` than every rep in the first third, `depthTrend` must be `'improving'`. Converse for `'declining'`.

**Test**: fast-check: construct records where last-third depths are all strictly below first-third depths; assert `'improving'`.

### P5 — Safe boundary
Empty array, single record, and records with `NaN` or `Infinity` in any field: `summarize` must not throw, must return a valid `SummaryResult` with `depthTrend === 'too-few'` for edge cases.

**Test**: unit tests for `summarize([])`, `summarize([oneRec])`, and `summarize([{depth:NaN, downMs:Infinity, upMs:0, asymmetry:0}])`.

**Mutation check (b)**: Remove the `< 6` guard in `depthTrend`. At least one of P5 (single-record test) or P4 must fail.

### P6 — Recording does not affect counting
The new `atBottomTimestampMs` field and the extended `repList.push` must not change `repCount` for any sequence of valid or invalid frames.

**Test**: fast-check in `rep-counter.test.js`: for any sequence of `(depthRatio, timestamp)` frames, `RepCounter.repCount` with and without the new record fields must be identical. (Implemented as a comparison of the repCount before and after removing the new push fields from `_validateAndRecord` via a stub.)
