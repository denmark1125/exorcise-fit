/**
 * snack-constants.js: named constants for the exorcism snack (Requirement 6 criterion 11).
 * Change a growth or shrink amount here and nowhere else. Not tunable at run time.
 */

// Demon size, in steps (decimals allowed). Visual scale is BASE + PER_STEP x size.
export const DEMON_MAX_STEPS = 5;
export const DEMON_SCALE_BASE = 1.0;
export const DEMON_SCALE_PER_STEP = 0.2;

// Growth: 1 step for every 60 minutes of Work-hours elapsed time.
export const MINUTES_PER_STEP = 60;

// Shrink amounts, in steps.
export const JUST_MOVED_SHRINK_STEPS = 1; // "I just moved" tap
export const SEGMENT_SHRINK_STEPS = 1; // per Segment that counted at least one Unit (Req 21.4)
export const FINISHED_SESSION_SHRINK_TOTAL = 3; // per cleared Stop, in total

// Work hours defaults (minutes from local midnight; weekday 0 = Sunday).
export const DEFAULT_WORK_START_MIN = 540; // 09:00
export const DEFAULT_WORK_END_MIN = 1080; // 18:00
export const DEFAULT_DAYS_OFF = Object.freeze([0, 6]); // Sunday and Saturday
export const SETTINGS_STEP_MIN = 30;

// Longest period scanned day by day. The demon is at its cap long before this.
export const MAX_SCAN_DAYS = 400;

// The Second move (Requirement 13 criterion 8): 'punch' or 'sumo-hold'. Stays 'sumo-hold' until the
// owner records a passing Punch gate in docs/punch-gate.md. moves.js chooseSecondMove() is the only reader.
export const SECOND_MOVE = 'sumo-hold';
// Segment lion (Requirement 14 criterion 1): 'enabled' or 'disabled'. Disabled until lion-detector.js
// exists; Stop 3 then runs squats, Second move, squats (Requirement 4 criterion 5).
export const LION_ENABLED = 'disabled';
// Sumo hold (Requirement 13 criteria 12, 13, 15).
export const SUMO_UNIT_MS = 3000;
export const SUMO_SHALLOW_AFTER_MS = 1000;
export const SUMO_SHALLOW_REPEAT_MS = 8000;
export const SECONDS_LEFT_MARKS = Object.freeze([20, 10, 5]);

// Stop 1 Tutorial (Requirement 10): message key in messages.js, drawn shape, slot length.
export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({ key: 'TUT_STAND', shape: 'stand', ms: 4500 }),
  Object.freeze({ key: 'TUT_SQUAT', shape: 'squat', ms: 4500 }),
  Object.freeze({ key: 'TUT_STOP', shape: 'hands', ms: 5000 }),
]);

export const TUTORIAL_PLANNED_MS = TUTORIAL_STEPS.reduce((sum, s) => sum + s.ms, 0); // 14000

// Defeat the demon (Requirement 4 criterion 9, owner 2026-11-25): each Segment has a count target;
// the demon's HP is the Stop's total. A Segment ends when its target is hit or after 60 s of
// unpaused time (the 60 s end counts as passing the Segment, with no blame).
// Boss's iPhone test 2026-11-27: shorter Stops (2 × 40 s + 10 s rest = at most 90 s); a Segment may set its own `seconds`.
export const SEGMENT_MAX_SECONDS = 40;
export const REST_MS = 10000; // rest between Segments: "Rest" and a countdown, nothing counted
export const TAUNT_AFTER_MS = 4000; // no Unit for 4 s: the demon taunts and gains 1 HP
export const TAUNT_MAX_PER_SEGMENT = 3;
export const LAZY_IMP_AFTER_MS = 6000; // no Unit for over 6 s: a lazy imp appears at the edge
export const LAZY_IMP_EVERY_MS = 6000; // at most one new imp per 6 s
export const LAZY_IMP_MAX = 3;
export const LAZY_IMP_SCALE = 0.4; // drawn from the Stop demon's art at about 40%
export const LAST_CALL_HP = 3; // "Last three!"

// Session rhythm (Requirement 9). Lead-in of every Segment: announce, 3-2-1, go.
export const INTRO_SLOT_MS = 3000;
export const SEGMENT_SCHEDULE = Object.freeze({ announceMs: 2500, countdownStepMs: 1000, goMs: 500 });
export const SILENCE_LIMIT_MS = 5000; // encourage after 5 s without an event (Requirement 17.2)
export const RESUME_VISIBLE_MS = 1000; // visible this long to leave the Out-of-frame pause
export const RESUME_COUNTDOWN_MS = 3000; // "Welcome back. 3, 2, 1, go."
export const OUT_OF_FRAME_END_MS = 60000; // pause longer than this ends the Session
export const STOP_REQUEST_WINDOW_MS = 5000; // second Raise-hands gesture must come within this
export const RAISE_HANDS_HOLD_MS = 1000;
export const GESTURE_RELEASE_MS = 500;
export const RESULTS_IDLE_MS = 60000; // camera released after this long without action on the result screen

// Audio (Requirement 17.7): Count sounds never louder than the voice.
export const VOICE_VOLUME = 1.0;
export const TONE_MASTER_GAIN = 0.25;
export const REMINDER_SAME_KEY_MS = 8000;
export const REMINDER_ANY_MS = 4000;
export const VOICE_STALE_MS = 4000;
export const VOICE_QUEUE_MAX = 3;
// Rep insights (batch 18): balance thresholds. Calibrated from one test environment; tune freely.
export const BALANCE_EVEN_THRESHOLD = 0.06;
export const BALANCE_UNEVEN_THRESHOLD = 0.12;
export const VOICE_START_TIMEOUT_MS = 3000;

// Result screen demon states (Requirement 21 criterion 10).
export const DEFEATED_SCALE = 0.6;
export const DEFEATED_OPACITY = 0.35;
export const PUSHED_BACK_SCALE = 0.85;
export const PUSHED_BACK_OPACITY = 0.7;

// Art (Requirement 24).
export const ART_LOAD_TIMEOUT_MS = 8000;
export const ART_START_WAIT_MS = 4000;
export const MAP_DEMON_BASE_VH = 8.1;
export const MAP_DEMON_SLOT_W_FRACTION = 0.28;
export const MAP_PORTRAIT_VH = 8;
