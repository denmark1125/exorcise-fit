/**
 * gesture-detector.js: the Raise-hands gesture (Requirement 19 criteria 5 to 14). Pure; time is passed in.
 *
 * A frame is "raised" when nose and both wrists are clearly visible, both wrists are above the nose
 * (smaller y is higher), AND the user is standing: depth ratio strictly above the Up threshold.
 * The standing rule means a high punch or a low lion step can never stop the Session.
 * The gesture fires after RAISE_HANDS_HOLD_MS of raised frames, then stays disarmed until the pose has
 * been not raised for GESTURE_RELEASE_MS, so holding the hands up cannot fire twice.
 */
import { Config } from './config.js';
import { RAISE_HANDS_HOLD_MS, GESTURE_RELEASE_MS } from './snack-constants.js';

const vis = (p) => !!p && typeof p.visibility === 'number' && p.visibility >= Config.visibilityMin;

export function isRaised(lm, depthRatio) {
  if (!Array.isArray(lm) || lm.length < 17) return false;
  const nose = lm[0];
  const wl = lm[15];
  const wr = lm[16];
  return (
    vis(nose) && vis(wl) && vis(wr) &&
    wl.y < nose.y && wr.y < nose.y &&
    typeof depthRatio === 'number' && depthRatio > Config.upThreshold
  );
}

export function createGesture() {
  return { since: null, armed: true, lowSince: null };
}

/** @returns {{ state, fired: boolean, holding: boolean }} */
export function step(state, { lm, depthRatio, nowMs }) {
  const raised = isRaised(lm, depthRatio);
  if (!state.armed) {
    if (raised) return { state: { ...state, lowSince: null }, fired: false, holding: false };
    const lowSince = state.lowSince ?? nowMs;
    const armed = nowMs - lowSince >= GESTURE_RELEASE_MS;
    return { state: { since: null, armed, lowSince: armed ? null : lowSince }, fired: false, holding: false };
  }
  if (!raised) return { state: { ...state, since: null }, fired: false, holding: false };
  const since = state.since ?? nowMs;
  if (nowMs - since >= RAISE_HANDS_HOLD_MS) {
    return { state: { since: null, armed: false, lowSince: null }, fired: true, holding: false };
  }
  return { state: { ...state, since }, fired: false, holding: true };
}

export const GestureDetector = { create: createGesture, step };
