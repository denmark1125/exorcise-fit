/**
 * rebaseline.js: notices that the standing baseline no longer matches the player's distance and
 * measures a new one (batch 22, Requirement 27 criteria 5 and 6). Pure: no DOM, no clock, no randomness.
 *
 * Why: the baseline (hip-to-knee distance on screen) is measured once, in Calibration. If the player
 * then stands further away (or closer), the standing depth ratio is no longer near 1.0: after a step
 * back it stays under upThreshold, the counter thinks the player is always squatting, and nothing counts.
 *
 * Trigger: the hips stay still (within STILL_RANGE of the standing hip-to-knee distance) for more than
 * STILL_MS while the depth ratio is below upThreshold the whole time (or above HIGH_RATIO the whole
 * time). Normal squats move the hips, and a stay at the bottom is shorter than STILL_MS.
 * Then SAMPLE_MS of stillness give the new baseline. The caller does not feed the counter while sampling.
 */
import { Config } from './config.js';

export const REBASE = Object.freeze({
  STILL_MS: 4000,
  SAMPLE_MS: 2000,
  STILL_RANGE: 0.06, // hip travel allowed while "still", as a fraction of the standing hip-to-knee distance
  HIGH_RATIO: 1.3, // a still player this far above the baseline got closer than at Calibration
  GAP_MS: 500, // a longer gap between frames (pause, lost body) starts the watch again
  MIN_DIST: 0.02, // a new hip-to-knee distance smaller than this is noise, not a standing player
});

/** The few numbers of one pose the watch needs. null when the pose is too short. */
export function frameFeatures(lm) {
  if (!lm || lm.length < 27) return null;
  const hipY = (lm[23].y + lm[24].y) / 2;
  const kneeY = (lm[25].y + lm[26].y) / 2;
  return { hipY, kneeY, hipW: Math.abs(lm[23].x - lm[24].x), kneeW: Math.abs(lm[25].x - lm[26].x) };
}

// A player who keeps moving but never gets back up to the standing ratio (batch 22 fix 2): the baseline is too
// large for the current distance, so the counter stays "descending" for ever. Not the hip-still rule: this
// one needs no stillness.
export const STUCK = Object.freeze({ MS: 6000, MIN_SWING: 0.15, TOP_FRACTION: 0.15, MAX_SAMPLES: 400 });

function createStuck() {
  return { since: null, lastMs: null, minRatio: Infinity, maxRatio: -Infinity, samples: [] };
}

export function createRebaseline() {
  return { mode: 'watch', since: null, lastMs: null, minHip: 0, maxHip: 0, lowAll: true, highAll: true, frames: [], sampleSince: null, stuck: createStuck() };
}

/** Watches for "moving, but never standing": ratio under upThreshold for STUCK.MS with a swing of at least MIN_SWING. */
function stepStuck(k, f, baseline, nowMs, cfg) {
  const dist = baseline.standingHipKneeDistance;
  const d = f.kneeY - f.hipY;
  const ratio = d / dist;
  if (ratio >= Config.upThreshold || (k.lastMs !== null && nowMs - k.lastMs > cfg.GAP_MS)) {
    return { stuck: ratio >= Config.upThreshold ? createStuck() : { ...createStuck(), since: nowMs, lastMs: nowMs, minRatio: ratio, maxRatio: ratio, samples: [{ d, hipY: f.hipY, hipW: f.hipW, kneeW: f.kneeW }] }, event: null };
  }
  const samples = [...k.samples, { d, hipY: f.hipY, hipW: f.hipW, kneeW: f.kneeW }].slice(-STUCK.MAX_SAMPLES);
  const next = { since: k.since ?? nowMs, lastMs: nowMs, minRatio: Math.min(k.minRatio, ratio), maxRatio: Math.max(k.maxRatio, ratio), samples };
  if (nowMs - next.since > STUCK.MS && next.maxRatio - next.minRatio >= STUCK.MIN_SWING) {
    // Standing is the top of the swing: the mean of the largest hip-to-knee distances seen.
    const top = [...samples].sort((a, b) => b.d - a.d).slice(0, Math.max(3, Math.ceil(samples.length * STUCK.TOP_FRACTION)));
    const nd = mean(top.map((x) => x.d));
    if (nd > cfg.MIN_DIST && nd < dist * Config.upThreshold) {
      const wide = top.filter((x) => x.hipW > 0);
      return {
        stuck: createStuck(),
        event: {
          type: 'done', stuck: true,
          baseline: {
            ...baseline, standingHipKneeDistance: nd, hipToKneeLength: nd, standingHipY: mean(top.map((x) => x.hipY)),
            standingHipWidth: wide.length ? mean(wide.map((x) => x.hipW)) : baseline.standingHipWidth,
          },
        },
      };
    }
  }
  return { stuck: next, event: null };
}

/** Both rules. The still rule needs a still player; the stuck rule works for one who keeps moving. */
export function stepRebaseline(s, f, baseline, nowMs, cfg = REBASE) {
  if (!f || !(baseline?.standingHipKneeDistance > 0) || !(f.kneeY - f.hipY > cfg.MIN_DIST)) return stepStill(s, f, baseline, nowMs, cfg);
  const sk = s.mode === 'watch' ? stepStuck(s.stuck ?? createStuck(), f, baseline, nowMs, cfg) : { stuck: createStuck(), event: null };
  if (sk.event) return { state: createRebaseline(), sampling: false, event: sk.event };
  const r = stepStill(s, f, baseline, nowMs, cfg);
  return { ...r, state: { ...r.state, stuck: r.state.mode === 'watch' ? sk.stuck : createStuck() } };
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function freshWatch(f, ratio, nowMs, cfg) {
  return { ...createRebaseline(), since: nowMs, lastMs: nowMs, minHip: f.hipY, maxHip: f.hipY, lowAll: ratio < Config.upThreshold, highAll: ratio > cfg.HIGH_RATIO };
}

/**
 * One frame with the body in view.
 * @param s state from createRebaseline()
 * @param f frameFeatures() of this frame
 * @param baseline the baseline now in use (needs standingHipKneeDistance)
 * @returns { state, sampling: boolean, event: null | {type:'start'} | {type:'done', baseline} | {type:'abort'} }
 */
function stepStill(s, f, baseline, nowMs, cfg = REBASE) {
  const dist = baseline?.standingHipKneeDistance;
  if (!f || !(dist > 0)) return { state: createRebaseline(), sampling: false, event: null };
  // Knees not clearly below the hips: not a standing or squatting body, so nothing to judge.
  if (!(f.kneeY - f.hipY > cfg.MIN_DIST)) return { state: createRebaseline(), sampling: false, event: null };
  const ratio = (f.kneeY - f.hipY) / dist;
  const still = cfg.STILL_RANGE * dist;

  if (s.mode === 'sample') {
    if (nowMs - s.lastMs > cfg.GAP_MS) return { state: createRebaseline(), sampling: false, event: { type: 'abort' } };
    const minHip = Math.min(s.minHip, f.hipY);
    const maxHip = Math.max(s.maxHip, f.hipY);
    if (maxHip - minHip > still) return { state: freshWatch(f, ratio, nowMs, cfg), sampling: false, event: { type: 'abort' } };
    const frames = [...s.frames, f];
    if (nowMs - s.sampleSince < cfg.SAMPLE_MS) {
      return { state: { ...s, minHip, maxHip, lastMs: nowMs, frames }, sampling: true, event: null };
    }
    const d = mean(frames.map((x) => x.kneeY - x.hipY));
    if (!(d > cfg.MIN_DIST)) return { state: freshWatch(f, ratio, nowMs, cfg), sampling: false, event: { type: 'abort' } };
    const withWidth = frames.filter((x) => x.hipW > 0);
    const next = {
      ...baseline,
      standingHipKneeDistance: d,
      hipToKneeLength: d,
      standingHipY: mean(frames.map((x) => x.hipY)),
      standingKneeWidthRatio: withWidth.length ? mean(withWidth.map((x) => x.kneeW / x.hipW)) : baseline.standingKneeWidthRatio,
      standingHipWidth: withWidth.length ? mean(withWidth.map((x) => x.hipW)) : baseline.standingHipWidth,
    };
    return { state: createRebaseline(), sampling: false, event: { type: 'done', baseline: next } };
  }

  // watch
  if (s.since === null || nowMs - s.lastMs > cfg.GAP_MS) {
    return { state: freshWatch(f, ratio, nowMs, cfg), sampling: false, event: null };
  }
  const minHip = Math.min(s.minHip, f.hipY);
  const maxHip = Math.max(s.maxHip, f.hipY);
  const lowAll = s.lowAll && ratio < Config.upThreshold;
  const highAll = s.highAll && ratio > cfg.HIGH_RATIO;
  if (maxHip - minHip > still || (!lowAll && !highAll)) {
    return { state: freshWatch(f, ratio, nowMs, cfg), sampling: false, event: null };
  }
  if (nowMs - s.since > cfg.STILL_MS) {
    return {
      state: { ...createRebaseline(), mode: 'sample', since: s.since, sampleSince: nowMs, lastMs: nowMs, minHip: f.hipY, maxHip: f.hipY, frames: [f] },
      sampling: true,
      event: { type: 'start' },
    };
  }
  return { state: { ...s, lastMs: nowMs, minHip, maxHip, lowAll, highAll }, sampling: false, event: null };
}
