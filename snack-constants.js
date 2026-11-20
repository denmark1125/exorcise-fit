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

// Stop plan (Requirement 4 criterion 9): planned total = tutorial + Segments + one gap between consecutive Segments.
export const TUTORIAL_PLANNED_MS = 14000;
export const GAP_PLANNED_MS = 8000;
export const STOP_TOLERANCE_MS = 30000;
