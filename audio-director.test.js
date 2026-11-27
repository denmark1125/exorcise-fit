// Feature: exorcism-snack, Property 38: Listening-only completeness
// Validates: Requirements 16.3, 16.10, 17.1
import { describe, it, expect } from 'vitest';
import { cuesFor, SESSION_EVENT_TYPES, createAudio } from './audio-director.js';

const SAMPLE = {
  prompt: { entry: { text: 'x', spoken: 'Take one step back.' } },
  intro: { text: 'Stop one. The Sitting Demon.' },
  tutorialStep: { index: 0 },
  segmentAnnounce: { detectorId: 'squats', first: true },
  countdown: { n: 3 },
  unit: { clean: true, index: 1 },
  formError: { kind: 'knees' },
  encourage: { n: 0 },
};

describe('every event is audible', () => {
  // demonSpawn is the one event without its own sound: its formError already played the bad tone.
  for (const type of SESSION_EVENT_TYPES.filter((t) => t !== 'demonSpawn')) {
    it(`${type} has a tone or a voice line`, () => {
      const c = cuesFor({ type, ...(SAMPLE[type] ?? {}) });
      expect(Boolean(c.tone) || Boolean(c.voice?.text)).toBe(true);
    });
  }

  it('the first Segment speaks the move and "Go at your own pace. Stop any time."', () => {
    expect(cuesFor({ type: 'segmentAnnounce', detectorId: 'squats', first: true }).voice.text).toBe(
      'Palanquin squats. Go at your own pace. Stop any time.',
    );
    expect(
      cuesFor({ type: 'segmentAnnounce', detectorId: 'squats', first: false, prev: { count: 12, unitName: { one: 'squat', many: 'squats' } } }).voice.text,
    ).toBe('12 squats. Next: Palanquin squats.');
  });

  it('every 5th Unit speaks the total; countdown numbers and form reminders are critical', () => {
    // Game feel v3: every rep is counted aloud.
    expect(cuesFor({ type: 'unit', clean: true, index: 5 }).voice.text).toBe('5.');
    expect(cuesFor({ type: 'unit', clean: true, index: 4 }).voice.text).toBe('4.');
    expect(cuesFor({ type: 'countdown', n: 2 }).voice).toMatchObject({ text: 'Two.', priority: 'critical' });
    expect(cuesFor({ type: 'formError', kind: 'shallow' }).voice).toMatchObject({ text: 'Go a little lower.', priority: 'critical', reminder: true });
  });

  it('a counted Unit plays the hit and the form tone in the same call, and no per-rep beep', () => {
    const played = [];
    const a = createAudio({
      voice: { isAvailable: () => true, prime() {}, speak() {}, cancel() {} },
      tone: { unlock() {}, play: (n) => played.push(n) },
    });
    a.cues({ type: 'unit', clean: false, index: 1 });
    expect(played).toEqual(['hit', 'bad']);
  });

  it('paused, positioning and resting: voice only, no tones (2026-11-29)', () => {
    for (const type of ['pause', 'stopRequest', 'rest', 'calibrationStart', 'calibrationDone', 'calibrationRetry', 'prompt']) {
      expect(cuesFor({ type, entry: { text: 'x', spoken: 'y' } }).tone ?? null).toBeNull();
    }
  });
});
