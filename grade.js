/**
 * grade.js: the Stop rating stamp S / A / B / C (batch 14). Pure. Encouragement only: every
 * grade has a friendly line, C included ("Moving is winning!"). Never used to lock anything.
 */
export const GRADES = Object.freeze(['S', 'A', 'B', 'C']);
export const AURA_COMBO = 8; // golden aura from this combo on

/**
 * @param perfect Perfect reps, reps = all counted reps, bestCombo = longest combo
 * S: at least 60% Perfect and a combo of 8; A: 40% or a combo of 6; B: 20% or a combo of 3; else C.
 */
export function stopGrade({ perfect = 0, reps = 0, bestCombo = 0 } = {}) {
  const ratio = reps > 0 ? perfect / reps : 0;
  if (ratio >= 0.6 && bestCombo >= AURA_COMBO) return 'S';
  if (ratio >= 0.4 || bestCombo >= 6) return 'A';
  if (ratio >= 0.2 || bestCombo >= 3) return 'B';
  return 'C';
}
/** The better of two grades (null = none yet). */
export function betterGrade(a, b) {
  if (!GRADES.includes(a)) return GRADES.includes(b) ? b : null;
  if (!GRADES.includes(b)) return a;
  return GRADES.indexOf(a) <= GRADES.indexOf(b) ? a : b;
}
