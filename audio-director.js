/**
 * audio-director.js: which tone and which Coach line each event gets (Requirements 16, 17).
 *
 * cuesFor(event, ctx) -> { tone?, voice? } is pure and total over SESSION_EVENT_TYPES: every state
 * change the user needs to know about is audible (Requirement 17 criterion 1, listening-only).
 * createAudio() joins it to the Voice and Tone adapters and gives snack-app.js its audio interface.
 */
import { MSG, getSegmentResult, getRepCall, getSecondsLeft, getCountdown } from './messages.js';
import { isZh } from './i18n.js';
import { TUTORIAL_STEPS } from './snack-constants.js';

export const SESSION_EVENT_TYPES = Object.freeze([
  'sessionStart', 'calibrationStart', 'calibrationDone', 'calibrationRetry', 'prompt',
  'intro', 'tutorialStep', 'tutorialEnd',
  'segmentAnnounce', 'countdown', 'segmentStart', 'segmentEnd',
  'unit', 'formError', 'demonSpawn', 'demonConvert',
  'beat', 'perfect', 'drumRoll', 'finisher',
  'vs', 'roundFight', 'windup', 'counter', 'projectileHit', 'special', 'phase2',
  'secondsLeft', 'taunt', 'lastThree', 'impSpawn', 'rest', 'encourage', 'pause', 'resumeCountdown', 'resume', 'stopRequest', 'stopRequestExpired',
  'sessionEnd', 'results', 'mapCleared', 'justMoved', 'runtimeError',
]);

/** Spoken move names (Requirements 11.2, 12, 13, 14); on-screen names live in messages.js. */
// Read at call time, so the current language (i18n.js) is used.
const SPOKEN_MOVE_EN = { punch: 'Song Jiang horse stance and punches.', lion: 'Lion dance lateral steps.' };
export const spokenMove = (detectorId) =>
  detectorId === 'squats' ? MSG.MOVE_SQUATS.spoken : detectorId === 'sumo-hold' ? MSG.MOVE_SUMO.spoken : SPOKEN_MOVE_EN[detectorId] ?? '';

const normal = (text, extra = {}) => ({ text, priority: 'normal', ...extra });
const critical = (text, extra = {}) => ({ text, priority: 'critical', ...extra });
const countWord = (n) => (n === 0 ? MSG.GO.spoken : getCountdown(n).spoken);

export function cuesFor(e, ctx = {}) {
  switch (e.type) {
    case 'sessionStart':
      return { voice: normal(MSG.SESSION_START.spoken) };
    case 'calibrationStart':
      return { voice: normal(MSG.HOLD_STILL.spoken) };
    case 'calibrationDone':
      return { tone: 'good', voice: normal(MSG.CALIBRATION_GOT_IT.spoken) };
    case 'calibrationRetry':
      return { voice: normal(MSG.CALIBRATION_RETRY.spoken, { reminder: true, key: 'retry' }) };
    case 'prompt':
      return { voice: normal(e.entry?.spoken ?? '', { reminder: true, key: e.entry?.text }) };
    case 'intro':
      return { voice: normal(e.text ?? '') };
    case 'tutorialStep':
      return { voice: normal(MSG[TUTORIAL_STEPS[e.index]?.key]?.spoken ?? '', { staleAfterMs: 3000 }) };
    case 'tutorialEnd':
      return { tone: 'good' };
    case 'segmentAnnounce': {
      const move = spokenMove(e.detectorId);
      // First Segment: the move name plus "Go at your own pace. Stop any time." in one line (Req 16.10).
      if (e.first) return { voice: normal(`${move} ${MSG.FIRST_SEGMENT_PACE.spoken}`, { staleAfterMs: 2500 }) };
      const prev = `${getSegmentResult(e.prev?.count, e.prev?.unitName)} ${isZh() ? '下一個：' : 'Next: '}`;
      return { voice: normal(`${prev}${move}`, { staleAfterMs: 2500 }) };
    }
    case 'countdown':
      return { tone: e.n === 0 ? 'good' : 'count', voice: critical(countWord(e.n)) };
    case 'segmentStart':
      return { tone: 'good' };
    case 'segmentEnd':
      return { tone: 'good' };
    case 'unit':
      return {
        tone: e.clean ? 'good' : 'bad',
        // Game feel v3: count every rep aloud ("1.", "2." ...); a late count is dropped, not queued up.
        voice: normal(getRepCall(e.index), { staleAfterMs: 1200 }),
        countTone: true,
      };
    case 'formError': {
      const line = e.kind === 'knees' ? MSG.KNEES_OUT : e.move === 'sumo-hold' ? MSG.SINK_DOWN : MSG.GO_LOWER;
      return { tone: 'bad', voice: critical(line.spoken, { reminder: true, key: e.kind }) };
    }
    case 'vs':
      return { tone: 'drumroll' };
    case 'roundFight':
      return { tone: 'drum', voice: normal(isZh() ? '開打！' : 'Fight!', { staleAfterMs: 1500 }) };
    case 'windup':
      return { tone: 'windup' };
    case 'counter':
      return { tone: 'counter', voice: critical(MSG.COUNTER.spoken) };
    case 'projectileHit':
      return { tone: 'whoosh' };
    case 'special':
      return { tone: 'special', voice: critical(MSG.MOVE_LION_BURST.spoken) };
    case 'phase2':
      return { tone: 'roar', voice: normal(MSG.PHASE_TWO.spoken) };
    case 'beat':
      return { tone: 'drum' };
    case 'perfect':
      return { tone: 'perfect' };
    case 'drumRoll':
      return { tone: 'drumroll' };
    case 'finisher':
      return { tone: 'finisher' };
    case 'taunt':
      return { tone: 'bad', voice: normal(MSG.TAUNT.spoken, { staleAfterMs: 2000 }) };
    case 'lastThree':
      return { voice: critical(MSG.LAST_THREE.spoken) };
    case 'impSpawn':
      return { tone: 'bad' };
    case 'rest':
      return { tone: 'good', voice: normal(MSG.REST.spoken) };
    case 'secondsLeft':
      return { voice: normal(getSecondsLeft(e.n), { staleAfterMs: 2000 }) };
    case 'demonSpawn':
      return { tone: null }; // the formError that caused it already played the bad tone
    case 'demonConvert':
      return { tone: 'converted', voice: normal(MSG.CONVERTED.spoken) };
    case 'encourage':
      return { voice: normal(e.n === 0 ? MSG.KEEP_GOING.spoken : MSG.YOU_GOT_THIS.spoken) };

    case 'pause':
      return { tone: 'bad', voice: critical(MSG.PAUSED.spoken) };
    case 'resumeCountdown':
      return { voice: critical(MSG.RESUME.spoken) };
    case 'resume':
      return { tone: 'good' };
    case 'stopRequest':
      return { tone: 'count', voice: critical(MSG.STOP_REQUEST.spoken) };
    case 'stopRequestExpired':
      return { tone: 'good' };
    case 'sessionEnd':
      return { tone: 'good' }; // the result lines are spoken by the result screen
    case 'results':
      return { tone: e.stamp ? 'stamp' : 'good' };
    case 'mapCleared':
      return { tone: 'stamp' };
    case 'justMoved':
      return { tone: 'converted' };
    case 'runtimeError':
      return { tone: 'bad', voice: critical(MSG.RUNTIME_ERROR.spoken) };
    default:
      return {};
  }
}

/** The audio interface snack-app.js uses. voice = createVoice(); tone = createTone(). */
export function createAudio({ voice, tone }) {
  return {
    isAvailable: () => voice.isAvailable(),
    unlock() {
      tone.unlock();
      voice.prime();
    },
    say(text, opts = {}) {
      if (text) voice.speak({ text, priority: opts.priority ?? 'normal', staleAfterMs: opts.staleAfterMs });
    },
    cues(event, ctx) {
      const c = cuesFor(event, ctx);
      if (c.countTone) {
        tone.play('count'); // the Count sound starts in the same tick (100 ms budget)
        tone.play('hit'); // every counted Unit is also a hit on the demon (mockup v2)
      }
      if (c.tone) tone.play(c.tone);
      if (c.voice?.text) voice.speak(c.voice);
      if (c.extra?.text) voice.speak(c.extra);
    },
    cancel() {
      voice.cancel();
    },
  };
}
