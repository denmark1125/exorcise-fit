/**
 * counting-handler.test.js — visibility pause behaviour (task 14.1, Req 5.5, 5.6).
 *
 * The handler reads time from performance.now(), so the test drives that clock.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('./status-bus.js', () => {
  let _msg = '';
  return {
    setCoach: vi.fn((msg) => { _msg = typeof msg === 'string' ? msg : msg.text; }),
    getCoach: () => _msg,
  };
});

import { CountingHandler } from './counting-handler.js';
import { RepCounter } from './rep-counter.js';
import { FormChecker } from './form-checker.js';
import { PhaseController } from './phase-controller.js';
import { getCoach, setCoach } from './status-bus.js';

const PAUSE_MSG = "I can't see your knees — step back a little.";
const STANDING_HIP_Y = 0.4;
const DIST = 0.25;
const BASELINE = {
  standingHipKneeDistance: DIST,
  standingKneeWidthRatio: 1.0,
  standingHipY: STANDING_HIP_Y,
  hipToKneeLength: DIST,
};

function lm({ hipY, ratio, visibility = 1 }) {
  const a = Array.from({ length: 27 }, () => ({ x: 0.5, y: 0.5, visibility }));
  a[23] = { x: 0.4, y: hipY, visibility };
  a[24] = { x: 0.6, y: hipY, visibility };
  a[25] = { x: 0.4, y: hipY + ratio * DIST, visibility };
  a[26] = { x: 0.6, y: hipY + ratio * DIST, visibility };
  return a;
}

// standing → mid-descent → bottom → mid-ascent → standing (hip drop 0.1 ≥ 0.0625)
const FRAMES = [
  { t: 1000, hipY: 0.4,  ratio: 1.0 },
  { t: 1100, hipY: 0.45, ratio: 0.75 },
  { t: 1500, hipY: 0.5,  ratio: 0.5 },
  { t: 1700, hipY: 0.45, ratio: 0.75 },
  { t: 1900, hipY: 0.4,  ratio: 1.0 },
];

let now = 0;
function feed(landmarks, t) {
  now = t;
  CountingHandler.onFrame(landmarks);
}
const feedFrame = (f, visibility = 1) => feed(lm({ ...f, visibility }), f.t);

beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  PhaseController.baseline = BASELINE;
  CountingHandler.reset();
  RepCounter.reset();
  FormChecker.reset();
  setCoach('');
  vi.mocked(setCoach).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  PhaseController.baseline = null;
});

describe('CountingHandler visibility pause', () => {
  it('control: a gap-free squat counts exactly once and shows no pause message', () => {
    FRAMES.forEach((f) => feedFrame(f));
    expect(RepCounter.repCount).toBe(1);
    expect(CountingHandler._paused).toBe(false);
    expect(getCoach()).not.toBe(PAUSE_MSG);
  });

  it('pauses mid-squat: no count change, message shown, RepCounter not called; resumes and counts once', () => {
    const spy = vi.spyOn(RepCounter, 'onFrame');

    feedFrame(FRAMES[0]);
    feedFrame(FRAMES[1]);
    feedFrame(FRAMES[2]);               // at bottom
    expect(spy).toHaveBeenCalledTimes(3);
    const phaseBefore = RepCounter._state.phase;
    expect(phaseBefore).toBe('atBottom');

    // Gap: low-visibility frames, a zero-pose frame, then low visibility again.
    feedFrame(FRAMES[3], 0.1);
    expect(CountingHandler._paused).toBe(true);
    expect(getCoach()).toBe(PAUSE_MSG);
    feed([], 1750);
    feedFrame(FRAMES[4], 0.1);
    expect(spy).toHaveBeenCalledTimes(3);            // not called during the gap
    expect(RepCounter.repCount).toBe(0);
    expect(RepCounter._state.phase).toBe(phaseBefore); // state untouched
    expect(getCoach()).toBe(PAUSE_MSG);

    // Visibility returns: resume from current state (no reset).
    feedFrame({ t: 1950, hipY: 0.45, ratio: 0.75 }); // ascending
    expect(CountingHandler._paused).toBe(false);
    expect(getCoach()).not.toBe(PAUSE_MSG);
    expect(RepCounter.repCount).toBe(0);
    feedFrame({ t: 2000, hipY: 0.4, ratio: 1.0 });   // standing → rep completes
    expect(RepCounter.repCount).toBe(1);

    // Standing frames afterwards must not double count.
    feedFrame({ t: 2100, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(1);
  });

  it('a zero-pose (empty landmarks) frame alone pauses counting', () => {
    const spy = vi.spyOn(RepCounter, 'onFrame');
    feed([], 1000);
    expect(CountingHandler._paused).toBe(true);
    expect(getCoach()).toBe(PAUSE_MSG);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('CountingHandler long-gap void (maxPauseMs)', () => {
  const toBottom = () => FRAMES.slice(0, 3).forEach((f) => feedFrame(f)); // ends at bottom, t=1500
  const squatAt = (t0) => FRAMES.forEach((f) => feedFrame({ ...f, t: f.t - 1000 + t0 }));

  it('short gap (500 ms) mid-squat: rep still counted once', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 2200, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 2300, hipY: 0.45, ratio: 0.75 });
    feedFrame({ t: 2400, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(1);
  });

  it('boundary: a gap of exactly maxPauseMs is not an abort', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 2700, hipY: 0.45, ratio: 0.75 }, 0.1);   // exactly 1000 ms
    expect(RepCounter._state.phase).toBe('atBottom');
    feedFrame({ t: 2700, hipY: 0.45, ratio: 0.75 });        // resume at exactly 1000 ms
    feedFrame({ t: 2800, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(1);
  });

  it('long gap (1500 ms) mid-squat, then the rest of the squat: not counted', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3200, hipY: 0.45, ratio: 0.75 }, 0.1);
    expect(RepCounter._state.phase).toBe('idle');
    expect(getCoach()).toBe(PAUSE_MSG);
    feedFrame({ t: 3300, hipY: 0.45, ratio: 0.75 });
    feedFrame({ t: 3400, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(0);
    expect(RepCounter.repList).toHaveLength(0);
  });

  it('long gap where the first visible frame arrives after the gap (no hidden frame in between): not counted', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3300, hipY: 0.45, ratio: 0.75 });
    feedFrame({ t: 3400, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(0);
  });

  it('long gap, user returns crouched at the bottom and stands up: not counted (half-rep safety)', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3200, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3300, hipY: 0.5, ratio: 0.5 });
    feedFrame({ t: 3600, hipY: 0.5, ratio: 0.5 });
    feedFrame({ t: 3900, hipY: 0.45, ratio: 0.75 });
    feedFrame({ t: 4200, hipY: 0.4, ratio: 1.0 });
    expect(RepCounter.repCount).toBe(0);
  });

  it('after a long-gap abort, a full squat from standing counts exactly once', () => {
    toBottom();
    feedFrame({ t: 1700, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3200, hipY: 0.45, ratio: 0.75 }, 0.1);
    feedFrame({ t: 3300, hipY: 0.4, ratio: 1.0 });   // seen standing
    squatAt(3400);
    expect(RepCounter.repCount).toBe(1);
  });

  it('long gap while standing idle: nothing breaks, next squat counts', () => {
    feedFrame({ t: 1000, hipY: 0.4, ratio: 1.0 });
    feedFrame({ t: 1100, hipY: 0.4, ratio: 1.0 }, 0.1);
    feedFrame({ t: 2600, hipY: 0.4, ratio: 1.0 }, 0.1);
    expect(RepCounter._state.phase).toBe('idle');
    expect(RepCounter.repCount).toBe(0);
    feedFrame({ t: 2700, hipY: 0.4, ratio: 1.0 });
    squatAt(2800);
    expect(RepCounter.repCount).toBe(1);
  });
});
