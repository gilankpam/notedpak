// End-of-turn buffering on top of the VAD: Silero cuts on every short pause, Smart Turn decides
// whether the speaker actually finished, so one sentence is sent to the speech model as one clip.

const SR = 16000;
export const SMART_TURN_SAMPLES = 8 * SR; // Smart Turn looks at the last 8 s
export const MAX_TURN_SAMPLES = 20 * SR; // send anyway, well inside Whisper's 30 s window
export const TURN_WAIT_MS = 2000; // "not finished" but silent this long: send anyway

// Smart Turn's preprocessing: keep the last 8 s, zero-pad at the start, then (WhisperFeatureExtractor
// do_normalize) zero-mean unit-variance over the whole padded window.
export function smartTurnInput(pcm) {
  const out = new Float32Array(SMART_TURN_SAMPLES);
  out.set(pcm.subarray(-SMART_TURN_SAMPLES), Math.max(0, SMART_TURN_SAMPLES - pcm.length));
  let mean = 0;
  for (const x of out) mean += x;
  mean /= out.length;
  let v = 0;
  for (const x of out) v += (x - mean) ** 2;
  const sd = Math.sqrt(v / out.length + 1e-7);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) / sd;
  return out;
}

// One speaker's turn. check(pcm) resolves true when the turn is complete; send(pcm) gets whole turns.
export function createTurnBuffer({ check, send, waitMs = TURN_WAIT_MS }) {
  let pcm = new Float32Array(0);
  let timer = null;
  let gen = 0; // bumped by anything that makes an in-flight check stale

  const flush = () => {
    clearTimeout(timer);
    gen++;
    if (pcm.length) send(pcm);
    pcm = new Float32Array(0);
  };

  return {
    flush,
    // speech resumed: hold the turn; the next speechEnd re-checks all of it
    speechStart() {
      clearTimeout(timer);
      gen++;
    },
    async speechEnd(clip) {
      if (!clip.length) return; // vad-web can hand over an empty clip on pause
      const joined = new Float32Array(pcm.length + clip.length);
      joined.set(pcm);
      joined.set(clip, pcm.length);
      pcm = joined;
      const g = ++gen;
      if (pcm.length >= MAX_TURN_SAMPLES) return flush();
      const done = await check(pcm);
      if (g !== gen) return;
      if (done) flush();
      else timer = setTimeout(flush, waitMs);
    },
  };
}
