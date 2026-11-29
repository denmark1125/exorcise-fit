# Rep Insights — Tasks

- [x] 1. `rep-insights.js` module with `summarize(records)` and helpers
  - Implements `depthTrend`, `tempo`, `balance`, threshold flags (`tempoValid`, `balanceValid`) as described in design.md
  - _Requirements: 2.1–2.3_
  - Verify: `npx vitest --run rep-insights.test.js`

- [x] 2. Per-rep record fields in `RepCounter`
  - Add `atBottomTimestampMs` to `_state`; extend `repList.push` with `depth`, `downMs`, `upMs`, `asymmetry` (skipped when `recordInsights = false`)
  - _Requirements: 1.1_
  - Verify: `npx vitest --run rep-counter.test.js`

- [x] 3. Wire insights into the report
  - `snack-app.js`: call `summarize` at session end; add `insights` to `app.results.report`
  - `snack-screens.js`: render up to 3 insight lines with numbers (depth %, tempo s/s); min-rep thresholds
  - `messages.js` / `messages-zh.js`: add catalogue entries; update `messages.test.js` export list
  - _Requirements: 3.1_
  - Verify: `npm test`; `npx vite build --mode development`

- [x] 4. Property tests and mutation checks (P1–P6)
  - `rep-insights.test.js` for P1–P5; `rep-counter.test.js` for P2 (mirror symmetry) and P6 (recordInsights flag)
  - Mutation check (a): sign the asymmetry in `rep-counter.js` → P2, P6, and two controls go red; restored with file tools
  - _Requirements: design.md P1–P6_
  - Verify: each mutation makes exactly the targeted test(s) go red; restore with file tools
