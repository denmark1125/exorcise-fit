/**
 * messages.js — the single catalogue of every user-facing coach message.
 *
 * Each entry is { text, distance, spoken?, screen? }:
 *   'far'  — read from about 2 m away; shown at 8vh, so it must be short.
 *   'near' — read while holding the phone (errors); shown at 4vh.
 *   spoken — the voice line (at most 10 words unless exempt, Requirement 16 criterion 7).
 *   screen — 'segment' for cues, move names and Tutorial texts (at most 28 characters on screen).
 * Spoken-only entries have text ''. They are never passed to setCoach().
 * messages.test.js estimates whether each message fits its font size.
 * Callers pass these entries to setCoach(); no other file may pass a string
 * literal to setCoach() (except '' to clear).
 */
import { isZh, zhNumber } from './i18n.js';
import { ZH, ZH_DAYS } from './messages-zh.js';

const entry = (distance) => (text, extra = {}) => ({ text, distance, ...extra });
const far = entry('far');
const near = entry('near');
const seg = (text, spoken) => far(text, spoken ? { spoken, screen: 'segment' } : { screen: 'segment' });
const say = (spoken) => ({ text: '', distance: 'far', spoken, spokenOnly: true });

/**
 * Each entry reads its text in the current language (i18n.js) when it is used: `text` and `spoken`
 * are getters over the English source and the zh-TW table (messages-zh.js). Everything else stays.
 */
function localized(id, en) {
  const e = { ...en };
  delete e.text;
  delete e.spoken;
  Object.defineProperty(e, 'text', { enumerable: true, get: () => (isZh() && ZH[id] ? ZH[id][0] : en.text) });
  if (en.spoken !== undefined) {
    Object.defineProperty(e, 'spoken', { enumerable: true, get: () => (isZh() && ZH[id]?.[1] ? ZH[id][1] : en.spoken) });
  }
  return Object.freeze(e);
}

const EN = {
  STARTING_UP: far('Starting up…'),
  LOADING: far("Loading… won't be long.", { spoken: "Loading. It won't take long." }),
  MODEL_READY: far('Model ready — camera next'),
  TAP_ALLOW: far('Tap Allow so the camera can see you.'),
  CAMERA_BLOCKED: near(
    'Camera access was blocked. Open your browser settings and allow the camera, then reload the page.',
    { spoken: 'The camera is blocked. Please allow it in settings.' },
  ),
  MODEL_FAILED: near("Couldn't load the pose model. Check your connection and reload.", {
    spoken: "Couldn't load. Please check your connection and reload.",
  }),
  CAMERA_ERROR: near('Something went wrong with the camera. Reload the page to try again.'),
  START_ERROR: near('Something went wrong while starting. Reload the page to try again.'),
  CANT_SEE_KNEES: far("I can't see your knees — step back a little.", {
    spoken: "I can't see your knees. Step back a little.",
  }),
  STEP_BACK: far('Step back until your whole body is in the frame.', { spoken: 'Take one step back.' }),
  // Batch 22: shoulders to knees must be in view (Requirement 27). The voice reuses the recorded "Take one step back." clip.
  STEP_BACK_SHOULDERS: far('Step back a little so your shoulders and knees fit in the frame.', { spoken: 'Take one step back.' }),
  ANKLES_HINT: far('Feet in the frame too, and the count is more accurate.'),
  REALIGN: far('Stand still, lining up again.', { spoken: 'Stand tall. Get ready.' }),
  HOLD_STILL: far('Hold still…', { spoken: 'Stand tall. Get ready.' }),
  CALIBRATION_RETRY: far("Step back a little — let's try again.", {
    spoken: "Step back a little. Let's try again.",
  }),
  CALIBRATION_DONE: far('Calibration done! Starting…'),
  GO_LOWER: far('Go a little lower.', { spoken: 'Go a little lower.' }),
  KNEES_OUT: far('Knees out!', { spoken: 'Knees out!' }),

  // ── Segment screen (Requirement 18; at most 28 characters on screen) ──────
  STEP_BACK_KNEES: seg('Step back. Show your knees.', "I can't see your knees. Step back a little."),
  PAUSED: seg('Paused. Step back in.', "Paused. Step back in when you're ready."),
  RESUME: seg('Welcome back. 3, 2, 1, go.', 'Welcome back. Three, two, one, go.'),
  STOP_REQUEST: seg('Stop now? Raise hands again.', 'Stop now? Raise both hands again.'),
  RAISE_HINT: near('Raise both hands, 1 second', { screen: 'segment' }),
  TUT_STAND: seg('Feet apart. Face the phone.', 'Feet shoulder-width apart. Face the phone. Whole body in view.'),
  TUT_SQUAT: seg('Sit back. Knees over toes.', 'Sit back like a palanquin chair, then stand up.'),
  TUT_STOP: seg('Hands up 1 second to stop.', 'Stand tall, raise both hands one second. Again to stop.'),
  CONVERTED: seg("Nice, that one's gone.", "Nice, that one's gone."),
  KEEP_GOING: seg('Keep going.', 'Keep going.'),
  // Fight spectacle (game feel v3 section 8). Screen text in English; move names in both languages.
  VS: seg('VS'),
  PLAYER_NAME: seg('Apprentice'),
  COUNTER: seg('Counter!', 'Counter!'),
  PHASE_TWO: seg('Phase 2!', 'Phase two!'),
  EXORCISED: seg('Exorcised!', 'Exorcised!'),
  MOVE_LION_BURST: seg('醒獅破 Lion Burst', 'Lion Burst!'),
  MOVE_IRON_ANCHOR: seg('千斤墜 Iron Anchor'),
  QI_LABEL: seg('Qi'),
  // Game feel v3 (owner, 2026-11-26): drum guide, Perfect, finisher, first-time demo.
  BEAT_DOWN: seg('Down'),
  BEAT_UP: seg('Up'),
  PERFECT: seg('Perfect!'),
  DEMON_DOWN: seg('Demon down!', 'Demon down!'),
  WATCH_ME: seg('Watch me', 'Watch me.'),
  YOUR_TURN: seg('Your turn, one squat', 'Your turn. One squat.'),
  // Defeat the demon (owner, 2026-11-25).
  TAUNT: seg('Tired already?', 'Tired already?'),
  LAST_THREE: seg('Last three!', 'Last three!'),
  REST: seg('Rest', 'Rest.'),
  YOU_GOT_THIS: seg("You've got this.", "You've got this."),
  CUE_SQUATS: seg('Sink low, stand tall.'),
  MOVE_SQUATS: seg('SQUATS', 'Palanquin squats.'),
  MOVE_SUMO: seg('SUMO HOLD', 'Sumo squat hold.'),
  CUE_SUMO: seg('Squat low, hold still 3 s'),
  SINK_DOWN: seg('Sink down a little.', 'Sink down a little.'),
  GO: seg('Go!', 'Go!'),

  // ── Spoken only ───────────────────────────────────────────────────────────
  SESSION_START: say("Let's go. Step back until I can see your knees."),
  FIRST_SEGMENT_PACE: say('Go at your own pace. Stop any time.'),
  CALIBRATION_GOT_IT: say('Got it. Here we go.'),

  // ── Temple Fair Map (near, read with the phone in hand) ───────────────────
  MAP_TITLE: near('Temple Fair Map'),
  NO_STAMP: near('No stamp yet.'),
  JUST_MOVED_BTN: near('I got up and moved'),
  JUST_MOVED: near('Thanks for telling us. The demon shrank.', {
    spoken: 'Thanks for telling us. The demon shrank.',
  }),
  STORAGE_UNAVAILABLE: near("Your progress can't be saved in this browser. You can still play."),
  VOICE_UNAVAILABLE: near("Voice isn't available in this browser. You'll see the coach on screen instead."),

  // ── Stop result and Map-cleared screens (near) ────────────────────────────
  NOT_CLEARED_ACK: near('Nice moving! Do every move once to clear this stop.', {
    spoken: 'Nice moving! Do every move once to clear this stop.',
  }),
  NOT_CLEARED_YET: near("This stop isn't cleared yet. Try it again any time."),
  STOPPED_ZERO: near("That's okay. Come back whenever you like.", {
    spoken: "That's okay. Come back whenever you like.",
  }),
  AUTO_STOP: near('No problem. We saved what you did.', { spoken: 'No problem. We saved what you did.' }),
  RUNTIME_ERROR: near('Something went wrong. We saved what you did.', {
    spoken: 'Something went wrong. We saved what you did.',
  }),
  STAMP_NEW: near('Stop stamp earned!', { spoken: 'Stop stamp earned!' }),
  STAMP_HAVE: near('Stamp already earned.'),
  NEXT_UNLOCKED: near('Next stop unlocked.', { spoken: 'Next stop unlocked.' }),
  BTN_NEXT_STOP: near('Next stop'),
  BTN_BACK_TO_MAP: near('Back to the map'),
  BTN_STOP: near('Stop'),
  MAP_CLEARED_TITLE: far('Map cleared! Well done.', {
    spoken: 'You cleared the whole map. Thank you for moving with us.',
  }),

  // ── Player HP and K.O. (boss decision, 2026-11-29). No blame: "K.O." and "Try again" only. ──
  KO: seg('K.O.!', 'K.O.!'),
  KO_CARD: near('The demon knocked you out'),
  BTN_RETRY: near('Try again', { spoken: 'Try again!' }),
  PLAYER_HIT: say('Ouch!'),
  PLAYER_LABEL: seg('You'),
  // ── "I got up and moved" (2026-11-29) ──
  JUST_MOVED_SUB: near('Even without the game — it shrinks the demon'),
  JUST_MOVED_DONE: near('The demon shrank!', { spoken: 'The demon shrank!' }),
  JUST_MOVED_LIMIT: near('Logged 3 times today'),
  // ── Workout report (2026-11-29). Counts and time only; no calories, no health claims. ──
  REPORT_TITLE: near('Workout report'),
  REPORT_SQUATS: near('squats'),
  REPORT_SUMO: near('sumo hold (s)'),
  REPORT_TIME: near('active time'),
  REPORT_PERFECT: near('Perfect'),
  REPORT_COMBO: near('best combo'),
  REPORT_COUNTER: near('counters'),
  REPORT_TODAY: near('Today'),

  // ── Palanquin Duet (.kiro/specs/palanquin-duet) ──
  DUO_TITLE: near('Palanquin Duet'),
  DUO_NEED_TWO: near('Two players: stand side by side, 3 m back', { spoken: 'Two players please. Stand side by side, three meters back.' }),
  DUO_TOGETHER: seg('Squat together!'),
  COUNTER_NOW: seg('Squat to counter!', 'Squat to counter!'),
  TAP_TO_SKIP: near('Tap to skip'),
  WINDUP_GO: seg('Squat!'),
  DUO_HEAD_CUT: near('One step back so your heads are in frame, or tilt the phone back a little', { spoken: 'One step back so your heads are in frame.' }),
  DUO_LEFT_BACK: near('Left player: one step back', { spoken: 'Left player, one step back.' }),
  DUO_RIGHT_BACK: near('Right player: one step back', { spoken: 'Right player, one step back.' }),
  DUO_BOTH_BACK: near('Both of you: one step back', { spoken: 'Both of you, one step back.' }),
  DUO_SPLIT: near("Step apart: leave one person's width between you", { spoken: "Step apart. Leave one person's width between you." }),
  DUO_PLACE_HINT: near('Phone low (about knee height); both step back about 4 big steps'),
  DUO_SYNC: seg('In sync!', 'In sync!'),
  DUO_TILT: seg('Tilting!', 'Tilting!'),
  DUO_DONE: near('Great carrying!', { spoken: 'Great carrying!' }),
  DUO_NOT_DONE: near('Almost! Squat together again.'), // no recorded clip: shown only (batch 23)
  DUO_SYNC_LABEL: seg('Sync'),
  DUO_STAT_SYNCS: near('sync lifts'),
  DUO_STAT_STREAK: near('best streak'),
  DUO_STAT_RATE: near('sync rate'),
  DUO_INTRO: say("Two of you, one palanquin. Squat together and it moves!"),

  // ── Readable screen (owner, 2026-11-27): position card, how-to, language, labels ──
  POSITION_CARD: near('Stand 2 m away, whole body in view', { spoken: 'Stand two meters away, whole body in view.' }),
  HOWTO_PHONE: near('Phone upright against a wall, stand 2 m away'),
  HOWTO_DRUM: near('Squat on the drum = hit the demon'),
  HOWTO_HANDS: near('Both hands up 1 second = pause'),
  HOWTO_GO: near("Let's go!"),
  HOWTO_SKIP: near('Skip'),
  LANG_SWITCH: near('中文'),
  SETTINGS_WORK_HOURS: near('Work hours'),
  SETTINGS_START: near('Start'),
  SETTINGS_END: near('End'),
  SETTINGS_DAYS_OFF: near('Days off (tap to change)'),
  SETTINGS_LANGUAGE: near('Language'),
  SETTINGS_BGM: near('Background music'),
  // Rep insights (batch 18, rep-insights spec). One sentence per analysis dimension; ≤ 28 chars.
  INSIGHT_IMPROVING: seg('Getting deeper!'),
  INSIGHT_DECLINING: seg('Shallower toward the end'),
  INSIGHT_STEADY:    seg('Even depth throughout'),
  INSIGHT_RUSHED:    seg('Try a bit slower'),
  INSIGHT_TEMPO_FMT: seg('Down {d}s · Up {u}s'),  // {d}/{u} are filled in by snack-screens.js
  INSIGHT_BALANCE_EVEN:  seg('Balanced left and right'),
  INSIGHT_BALANCE_SLIGHT: seg('Slight left-right lean'),
  INSIGHT_BALANCE_UNEVEN: seg('Try to even out sides'),
  GRADE_S: near('Perfect festival!'),
  GRADE_A: near('Great rhythm!'),
  GRADE_B: near('Nice moves!'),
  GRADE_C: near('Moving is winning!'),
  BGM_ON: near('On'),
  BGM_OFF: near('Off'),
  BTN_DONE: near('Done'),
  BTN_BACK: near('Back'),
  STAT_DEMON_SIZE: near('demon size'),
  STAT_TIME: near('time'),
  COMBO: near('combo!'),
};

export const MSG = Object.freeze(Object.fromEntries(Object.entries(EN).map(([id, e]) => [id, localized(id, e)])));

/** Countdown shown during calibration: "Get ready… N" (far). */
export const getReady = (n) => Object.freeze(far(isZh() ? `準備… ${n}` : `Get ready… ${n}`));

// ── Builders. Each takes integers and falls back to 0 for anything else. ─────
const int = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three'];

/** Segment countdown: 3, 2, 1 (far, spoken "Three." ...). */
export const getCountdown = (n) => {
  const k = Math.min(3, int(n));
  const spoken = isZh() ? `${zhNumber(k)}。` : `${NUMBER_WORDS[k]}.`;
  return Object.freeze({ text: String(k), distance: 'far', screen: 'segment', spoken });
};

/** Sumo hold Segment seconds left (Requirement 13 criterion 15): "Ten seconds left." */
const LEFT_WORDS = { 20: 'Twenty', 10: 'Ten', 5: 'Five' };
export const getSecondsLeft = (n) =>
  isZh() ? `還剩${zhNumber(int(n))}秒。` : `${LEFT_WORDS[int(n)] ?? int(n)} seconds left.`;

/** Round banner at each Segment start: "Round 1 — Fight!" */
export const getRoundFight = (n) =>
  isZh() ? `第 ${Math.max(1, int(n))} 回合，開打！` : `Round ${Math.max(1, int(n))} — Fight!`;

/** The single banner during a rest: "Rest 10" / 「休息 10」. */
export const getRestBanner = (n) => `${MSG.REST.text} ${int(n)}`;

/** "12 squats." (zh: "12 下。") */
export const getSegmentResult = (count, unit) => {
  const n = int(count);
  if (isZh()) return `${n} 下。`;
  const u = unit && typeof unit === 'object' ? unit : { one: 'move', many: 'moves' };
  return `${n} ${n === 1 ? u.one : u.many}.`;
};

/** The count box label under the number: "squats" / zh "下". */
export const getUnitLabel = (count, unit) => {
  if (isZh()) return '下';
  const u = unit && typeof unit === 'object' ? unit : { one: 'move', many: 'moves' };
  return int(count) === 1 ? u.one : u.many;
};

/** Every rep counted aloud: "5." / zh "五。" */
export const getRepCall = (n) => (isZh() ? `${zhNumber(int(n))}。` : `${int(n)}.`);

/** Combo rank text (fight.js gives the English rank). */
const ZH_RANK = { Good: '好！', Great: '很好！', Awesome: '超猛！', 'Legend!': '神！' };
export const getRank = (rank) => (isZh() ? ZH_RANK[rank] ?? '' : rank ?? '');

/** Day name for the settings sheet, 0 = Sunday. */
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const getDayName = (d) => (isZh() ? ZH_DAYS : EN_DAYS)[int(d) % 7];

/** The Temple Fair Map time line (Requirement 3 criteria 3 to 6). view = demon-time entryView(). */
export const getMapTimeText = (view, enText) => {
  if (!isZh()) return enText;
  switch (view?.kind) {
    case 'welcome': return '歡迎！你的妖怪還很小。';
    case 'day-off': return '今天休假，妖怪在休息。';
    case 'resting': return '妖怪在休息，只有上班時間會長大。';
    default: return `距離上次一起動：${int(view?.hours)} 小時 ${String(int(view?.minutes)).padStart(2, '0')} 分（只算上班時間）`;
  }
};

/** Map labels: the primary button and a locked Stop's hint. */
export const getPrimaryLabel = (kind, n, enLabel) => {
  if (!isZh()) return enLabel;
  if (kind === 'replay') return '重玩一站';
  return kind === 'start' ? `開始：第 ${int(n)} 站` : `繼續：第 ${int(n)} 站`;
};
export const getLockHint = (n, enHint) => (isZh() ? `過了第 ${int(n)} 站就開放` : enHint);

/**
 * Requirement 21 criterion 2, first matching rule. unitWord 'reps' or 'moves'.
 */
export const getResultsSentence = (n, k, s, unitWord = 'reps') => {
  const [N, K, S] = [int(n), int(k), int(s)];
  if (isZh()) {
    if (K >= 1) return `${N} 下，${K} 下膝蓋往內夾，下次腳再打開一點。`;
    if (S >= 1) return `${N} 下，${S} 下蹲得淺了點，穩的話再低一點。`;
    if (N >= 1) return `${N} 下，動作都很漂亮，讚！`;
    return '謝謝你陪我動一動，下次見。';
  }
  const w = unitWord === 'moves' ? 'moves' : 'reps';
  if (K >= 1) return `${N} ${w}, ${K} with knees caving in — widen your stance next time.`;
  if (S >= 1) return `${N} ${w}, ${S} a little shallow — go a bit lower if it feels steady.`;
  if (N >= 1) return `${N} ${w}, all with good form. Nice work!`;
  return 'Thanks for moving with us. See you next time.';
};

/** Requirement 20 criterion 2: "Thanks for moving with us. 7 squats counted." */
export const getStoppedAck = (count, unit) =>
  isZh()
    ? `謝謝你陪我動一動，算到 ${int(count)} 下。`
    : `Thanks for moving with us. ${getSegmentResult(count, unit).slice(0, -1)} counted.`;

/** "3 demons converted." */
export const getConverted = (n) => {
  const k = int(n);
  if (isZh()) return `打掉 ${k} 隻小鬼`;
  return `${k} ${k === 1 ? 'demon' : 'demons'} converted.`;
};

/** Minutes and seconds, "3:05". */
export const formatMinSec = (ms) => {
  const s = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The workout report's "today" line: "Today: 24 squats · 3:10" / 「今天累計：深蹲 24 下・3:10」. */
/** Duet node after a clear: "best 80%" / 「最佳 80%」 (batch 15). */
export const getDuetBest = (rate) => (isZh() ? `最佳 ${int(rate)}%` : `best ${int(rate)}%`);
export const getTodayLine = (squats, activeMs) =>
  isZh() ? `今天累計：深蹲 ${int(squats)} 下・${formatMinSec(activeMs)}` : `Today: ${int(squats)} squats · ${formatMinSec(activeMs)}`;

/** Stop label first line: "Stop 1: Temple Plaza" / 「第 1 站・廟埕」. */
export const getStopLabel = (number, placeName) =>
  isZh() ? `第 ${int(number)} 站・${placeName}` : `Stop ${int(number)}: ${placeName}`;
