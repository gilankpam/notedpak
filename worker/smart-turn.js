// Smart Turn v3.2 (pipecat-ai, BSD-2): is the speaker done, given the audio of their turn so far?
import { WhisperFeatureExtractor } from "@huggingface/transformers";
// vad-web's own onnxruntime build, so it loads the same-origin wasm in public/vad (works offline)
import * as ort from "../node_modules/@ricky0123/vad-web/node_modules/onnxruntime-web/dist/ort.wasm.min.mjs";
import { smartTurnInput } from "../lib/turns.js";

const MODEL_URL = "https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/main/smart-turn-v3.2-cpu.onnx";
ort.env.wasm.wasmPaths = `${import.meta.env.BASE_URL}vad/`;

const extractor = new WhisperFeatureExtractor({
  feature_size: 80, sampling_rate: 16000, hop_length: 160, n_fft: 400,
  chunk_length: 8, n_samples: 128000, nb_max_frames: 800,
});

async function load() {
  const cache = await caches.open("smart-turn");
  let res = await cache.match(MODEL_URL);
  if (!res) {
    res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`Smart Turn download failed: ${res.status}`);
    await cache.put(MODEL_URL, res.clone());
  }
  return ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()));
}

let session = load(); // start downloading as soon as recording starts

self.onmessage = async ({ data: pcm, ports: [reply] }) => {
  try {
    const s = await session;
    const { input_features: f } = await extractor(smartTurnInput(pcm));
    const out = await s.run({ input_features: new ort.Tensor("float32", f.data, f.dims) });
    reply.postMessage({ complete: out.logits.data[0] > 0.5 }); // already a sigmoid probability
  } catch (error) {
    session = session.catch(load); // a failed download is retried on the next turn
    reply.postMessage({ error: error.message });
  }
};
