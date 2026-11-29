/**
 * audio-director.js: which tone and which Coach line each event gets (Requirements 16, 17).
 *
 * cuesFor(event, ctx) -> { tone?, voice? } is pure and total over SESSION_EVENT_TYPES: every state
 * change the user needs to know about is audible (Requirement 17 criterion 1, listening-only).
 * createAudio() joins it to the Voice and Tone adapters and gives snack-app.js its audio interface.
 */
import { MSG, getSegmentResult, getRepCall, getSecondsLeft, getCountdown } from './messages.js';
import { isZh } from './i18n.js';
import { repClip, SHOUTS } from './voice-clips.js';
import { TUTORIAL_STEPS } from './snack-constants.js';
import { isGuide, GUIDE_WITH_MUSIC } from './sfx.js';

export const SESSION_EVENT_TYPES = Object.freeze([
  'sessionStart', 'calibrationStart', 'calibrationDone', 'calibrationRetry', 'prompt',
  'intro', 'tutorialStep', 'tutorialEnd',
  'segmentAnnounce', 'countdown', 'segmentStart', 'segmentEnd',
  'unit', 'formError', 'demonSpawn', 'demonConvert',
  'beat', 'windupGo', 'perfect', 'drumRoll', 'finisher', 'playerHit', 'ko',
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
      return { voice: normal(MSG.CALIBRATION_GOT_IT.spoken) }; // getting into position: voice only
    case 'calibrationRetry':
      return { voice: normal(MSG.CALIBRATION_RETRY.spoken, { reminder: true, key: 'retry' }) };
    case 'prompt':
      return { voice: normal(e.entry?.spoken ?? '', { reminder: true, key: e.entry?.text }) };
    case 'intro':
      if (e.quick) return {}; // a replayed Stop: no spoken intro (2026-12-03)
      return { voice: normal(e.text ?? '', { clip: ctx.stopNumber ? `intro_${ctx.stopNumber}` : null }) };
    case 'tutorialStep':
      return { voice: normal(MSG[TUTORIAL_STEPS[e.index]?.key]?.spoken ?? '', { staleAfterMs: 3000 }) };
    case 'tutorialEnd':
      return { tone: 'good' };
    case 'segmentAnnounce': {
      const move = spokenMove(e.detectorId);
      const moveClip = e.detectorId === 'squats' ? 'move_squats' : e.detectorId === 'sumo-hold' ? 'move_sumo' : null;
      // First Segment: the move name plus "Go at your own pace. Stop any time." (Req 16.10).
      // With recorded clips these are two clips in a row; the speech fallback keeps one line.
      if (e.first) {
        return {
          voice: normal(`${move} ${MSG.FIRST_SEGMENT_PACE.spoken}`, { staleAfterMs: 2500, clip: moveClip }),
          extra: normal(MSG.FIRST_SEGMENT_PACE.spoken, { staleAfterMs: 6000, clip: 'pace', clipOnly: true }),
        };
      }
      const prev = `${getSegmentResult(e.prev?.count, e.prev?.unitName)} ${isZh() ? '下一個：' : 'Next: '}`;
      // After a rest: "rest is over", then the move name.
      return {
        voice: normal(`${prev}${move}`, { staleAfterMs: 2500, clip: 'rest_end' }),
        extra: normal(move, { staleAfterMs: 6000, clip: moveClip, clipOnly: true }),
      };
    }
    case 'countdown':
      // The recorded "3, 2, 1, go" is one clip, started at 3; 2, 1 and go are text only then.
      return { tone: e.n === 0 ? 'good' : 'count', voice: critical(countWord(e.n), { clip: e.n === 3 ? 'countdown' : null }) };
    case 'segmentStart':
      return { tone: 'good' };
    case 'segmentEnd':
      return { tone: 'good' };
    case 'unit':
      return {
        tone: e.clean ? 'good' : 'bad',
        // Every rep counted aloud, lowest priority: dropped while anything else plays, cut off by any
        // new line; above 12 no number is said (clips n1…n12).
        voice: { text: getRepCall(e.index), priority: 'low', staleAfterMs: 1200, clip: repClip(e.index) },
        countTone: true,
      };
    case 'formError': {
      const line = e.kind === 'knees' ? MSG.KNEES_OUT : e.move === 'sumo-hold' ? MSG.SINK_DOWN : MSG.GO_LOWER;
      return { tone: 'bad', voice: critical(line.spoken, { reminder: true, key: e.kind }) };
    }
    case 'vs':
      return { tone: 'drumroll' };
    case 'roundFight':
      return { tone: 'drum', voice: normal(isZh() ? '開打！' : 'Fight!', { staleAfterMs: 1500, clip: 'round_fight' }) };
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
      return { tone: e.up ? 'drumUp' : 'drum' };
    case 'windupGo':
      return { tone: 'windupGo' }; // recorded big drum + cymbal; synth fallback: 'counter'
    case 'auraBeat':
      return { tone: 'auraBeat' }; // combo 8+: drum_big at 40% on beat 1 (recorded only; no synth stand-in)
    case 'perfect':
      return { tone: 'perfect' };
    case 'drumRoll':
      return { tone: 'drumroll' };
    case 'finisher':
      return {
        tone: 'finisher',
        voice: critical(MSG.DEMON_DOWN.spoken, { clip: 'demon_down' }),
        extra: normal(MSG.EXORCISED.spoken, { clip: 'exorcised', staleAfterMs: 4000 }),
      };
    // Recorded-voice events (owner, 2026-11-28).
    case 'lastOne':
      return { voice: critical('', { clip: 'last_one' }) };
    case 'sumoLeft':
      return { voice: { text: '', priority: 'low', staleAfterMs: 800, clip: `sumo_left_${e.n}` } };
    case 'sumoDone':
      return { voice: normal('', { clip: 'sumo_done', staleAfterMs: 1500 }) };
    case 'shout':
      return { voice: normal('', { clip: e.clip, staleAfterMs: 1500 }) };
    case 'watchMe':
      return { voice: normal(MSG.WATCH_ME.spoken) };
    case 'taunt':
      return { tone: 'bad', voice: normal(MSG.TAUNT.spoken, { staleAfterMs: 2000 }) };
    case 'lastThree':
      return { voice: critical(MSG.LAST_THREE.spoken) };
    case 'impSpawn':
      return { tone: 'bad', voice: normal('', { clip: 'imp_appear', staleAfterMs: 2000 }) };
    case 'rest':
      return { voice: normal(MSG.REST.spoken) };
    case 'secondsLeft':
      return { voice: normal(getSecondsLeft(e.n), { staleAfterMs: 2000 }) };
    case 'demonSpawn':
      return { tone: null }; // the formError that caused it already played the bad tone
    case 'demonConvert':
      return { tone: 'converted', voice: normal(MSG.CONVERTED.spoken) };
    case 'encourage':
      return { voice: normal(e.n === 0 ? MSG.KEEP_GOING.spoken : MSG.YOU_GOT_THIS.spoken) };

    // Paused, getting into position or resting: the coach's voice only, no beeps (2026-11-29).
    case 'pause':
      return { voice: critical(MSG.PAUSED.spoken) };
    case 'resumeCountdown':
      return { voice: critical(MSG.RESUME.spoken) };
    case 'resume':
      return { tone: 'good' };
    case 'stopRequest':
      return { voice: critical(MSG.STOP_REQUEST.spoken) };
    case 'stopRequestExpired':
      return { tone: 'good' };
    // The Apprentice is hit, and K.O. (2026-11-29).
    case 'playerHit':
      return { tone: 'playerhit', voice: critical(MSG.PLAYER_HIT.spoken, { clip: 'player_hit' }) };
    case 'ko':
      return { tone: 'ko', voice: critical(MSG.KO.spoken, { clip: 'ko' }) };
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

/**
 * The audio interface snack-app.js uses. voice = the recorded clip voice (voice-clips.js) or a
 * speech voice (voice.js); tone = createTone(). `later` and `random` are injected for tests.
 */
/** Synth stand-ins for tones that exist only as recorded sounds. */
const SYNTH_FALLBACK = Object.freeze({ windupGo: 'counter' });

/**
 * Plays a tone: the recorded instrument (sfx.js) when loaded, else the synthesised one (batch 13 v3).
 * The guide drums drop to 50% while the music plays (its kick and clap mark the beat too).
 */
export function playTone(name, { tone, sfx = null, musicPlaying = () => false }) {
  const scale = isGuide(name) && musicPlaying() ? GUIDE_WITH_MUSIC : 1;
  if (sfx?.play(name, scale)) return 'sfx';
  tone.play(SYNTH_FALLBACK[name] ?? name);
  return 'synth';
}

export function createAudio({ voice, tone, sfx = null, musicPlaying = () => false, later = (fn, ms) => setTimeout(fn, ms), random = Math.random }) {
  let nextShoutAt = 2 + Math.floor(random() * 2); // a short shout every 2 to 3 reps
  const hasVoice = (l) => l && (l.text || l.clip);
  const play = (name) => playTone(name, { tone, sfx, musicPlaying });
  return {
    isAvailable: () => voice.isAvailable(),
    unlock() {
      tone.unlock();
      sfx?.preload(); // the 9 recorded sounds, once the audio context exists
      voice.prime();
    },
    preload: (ids) => voice.preload?.(ids),
    preloadIdle: (ids) => (voice.preloadIdle ?? voice.preload)?.call(voice, ids), // one clip at a time in idle time (batch 20)

    say(text, opts = {}) {
      if (text) voice.speak({ text, priority: opts.priority ?? 'normal', staleAfterMs: opts.staleAfterMs });
    },
    cues(event, ctx) {
      const c = cuesFor(event, ctx);
      if (c.countTone) {
        // Each counted Unit is a hit on the demon, in the same tick (100 ms budget). No per-rep beep any
        // more: the coach counts aloud (boss's test, 2026-11-29).
        play('hit');
      }
      if (c.tone) play(c.tone);
      if (hasVoice(c.voice)) voice.speak(c.voice);
      // A clip-only extra (two recorded clips for one speech line) is skipped by the speech fallback.
      if (hasVoice(c.extra) && !(c.extra.clipOnly && !voice.preload)) voice.speak(c.extra);
      if (event.type === 'unit' && voice.preload && event.index >= nextShoutAt) {
        nextShoutAt = event.index + 2 + Math.floor(random() * 2);
        const pick = SHOUTS[Math.floor(random() * SHOUTS.length)];
        later(() => voice.speak({ text: '', priority: 'normal', staleAfterMs: 1500, clip: pick }), 400);
      }
    },
    cancel() {
      voice.cancel();
    },
  };
}
