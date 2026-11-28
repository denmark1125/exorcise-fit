/**
 * sfx.js: recorded instrument sounds (batch 13 v3; sources in docs/sfx-sources.md, CC0).
 *
 * The 9 files are this app's own static files under /sfx/ (same origin, GET only, nothing is sent).
 * They are decoded once into AudioBuffers and played with AudioBufferSourceNode. A sound that is not
 * loaded (yet, or ever) returns false, and the caller plays the synthesised tone instead.
 */
export const SFX_NAMES = Object.freeze([
  'drum_down', 'drum_up', 'drum_big', 'block', 'gong_small', 'gong_big', 'cymbal', 'firecracker', 'sticks',
]);

/** Which recorded sounds replace each synthesised tone (name → [[sfx, gain]]). */
export const SFX_FOR = Object.freeze({
  drum: [['drum_down', 1], ['block', 0.7]], // the guide drum "Down"
  drumUp: [['drum_up', 0.8]], // the guide drum "Up"
  hit: [['drum_big', 0.6]],
  perfect: [['gong_small', 1]],
  drumroll: [['firecracker', 1]], // combo 5 / 10
  counter: [['cymbal', 1], ['drum_big', 1]],
  finisher: [['gong_big', 1], ['firecracker', 1]], // exorcised
  count: [['block', 1]], // 3, 2, 1 countdown
  windupGo: [['drum_big', 1], ['cymbal', 1]], // Stop 3 wind-up "Squat!"
  auraBeat: [['drum_big', 0.4]], // combo 8+: an extra big drum on beat 1 of the bar (batch 14)
});
/** The guide drums drop to 50% while the music plays (its kick and clap already mark the beat). */
export const GUIDE_WITH_MUSIC = 0.5;
export const isGuide = (name) => name === 'drum' || name === 'drumUp';

/** @param env { getCtx(): AudioContext|null, load(url): Promise<ArrayBuffer>, gain: number } */
export function createSfx(env) {
  const buffers = {};
  let started = false;
  return {
    /** Fetch and decode all 9 once the audio context exists (after the Start tap). Never throws. */
    preload() {
      const ctx = env.getCtx();
      if (started || !ctx) return;
      started = true;
      for (const name of SFX_NAMES) {
        Promise.resolve()
          .then(() => env.load(`/sfx/${name}.mp3`))
          .then((data) => ctx.decodeAudioData(data))
          .then((buf) => { buffers[name] = buf; })
          .catch(() => {}); // stays synthesised
      }
    },
    loaded: (name) => !!buffers[name],
    /** Plays the recorded version of `tone`; false when any part is not loaded (use the synth). */
    play(tone, scale = 1) {
      const parts = SFX_FOR[tone];
      const ctx = env.getCtx();
      if (!parts || !ctx || !parts.every(([n]) => buffers[n])) return false;
      try {
        for (const [n, g] of parts) {
          const src = ctx.createBufferSource();
          src.buffer = buffers[n];
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(g * scale * (env.gain ?? 1), ctx.currentTime);
          src.connect(gain);
          gain.connect(env.out?.() ?? ctx.destination);
          src.start();
        }
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Browser loader: a plain same-origin GET of a local /sfx/ file. */
export const loadLocalSfx = (url) => fetch(`/sfx/${url.slice('/sfx/'.length)}`).then((r) => r.arrayBuffer());
