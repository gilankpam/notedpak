import {
  pipeline,
  AutoProcessor,
  AutoModel,
  AutoModelForAudioFrameClassification,
  TextStreamer,
  Tensor,
  env
} from "@huggingface/transformers";
import { getAsrModel, maxNewTokens, pickLanguage } from "../lib/asr-models.js";
import { loadErrorMessage } from "../lib/offline.js";
import { createSpeakerGrouper } from "../lib/speakers.js";
import { speakerParts, mergeAdjacent } from "../lib/segments.js";

env.allowLocalModels = false;

// Holds the one loaded speech-recognition pipeline; any model in lib/asr-models.js works.
class AutomaticSpeechRecognitionPipeline {
  static asr = null;
  static entry = null;

  static getInstance() {
    if (!this.asr) {
      throw new Error('Model is not loaded')
    }
    return [this.asr, this.entry];
  }

  static async loadModel(progress_callback, modelId) {
    const entry = getAsrModel(modelId);
    if (this.asr && this.entry.id === entry.id) {
      return [this.asr, this.entry];
    }
    await this.unloadModel();
    // Linux Chrome often has no WebGPU adapter (flag off / GPU blocklisted): run on CPU instead
    const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
    if (!adapter) console.warn("No WebGPU adapter; speech model runs on CPU (wasm)");
    this.asr = await pipeline('automatic-speech-recognition', entry.repo, {
      dtype: entry.dtype,
      device: adapter ? "webgpu" : "wasm",
      progress_callback,
    });
    this.entry = entry;
    return [this.asr, this.entry];
  }

  static async unloadModel() {
    const asr = this.asr;
    this.asr = null;
    this.entry = null;
    if (asr) {
      await asr.dispose();
    }
  }
}

class SpeakerVerificationPipeline {
  static model_id = "onnx-community/wespeaker-voxceleb-resnet34-LM";
  static model = null;
  static processor = null;

  static async getInstance(progress_callback = () => {}) {
    if (!this.processor) {
      this.processor = await AutoProcessor.from_pretrained(this.model_id, {
            device: 'wasm',
            dtype: 'fp32',
            progress_callback
        });
    }
    if (!this.model) {
      this.model = await AutoModel.from_pretrained(this.model_id, {
            device: 'wasm',
            dtype: 'fp32',
            progress_callback
        });
    }

    return [this.processor, this.model];
  }

  static async unloadModel() {
    const model = this.model;
    this.processor = null;
    this.model = null;
    if (model) {
      await model.dispose();
    }
  }
}

// Who speaks when inside a clip, so back-to-back speakers are split even without a pause between them.
class SegmentationPipeline {
  static model_id = "onnx-community/pyannote-segmentation-3.0";
  static model = null;
  static processor = null;

  static async getInstance(progress_callback = () => {}) {
    this.processor ??= await AutoProcessor.from_pretrained(this.model_id, { progress_callback });
    this.model ??= await AutoModelForAudioFrameClassification.from_pretrained(this.model_id, {
      device: "wasm",
      dtype: "fp32",
      progress_callback,
    });
    return [this.processor, this.model];
  }

  static async unloadModel() {
    const model = this.model;
    this.processor = null;
    this.model = null;
    if (model) {
      await model.dispose();
    }
  }
}

const SR = 16000;
const slice = (audio, { start, end }) => audio.subarray(Math.round(start * SR), Math.round(end * SR));

// The clip as [{ start, end, speaker }] (seconds, meeting speaker ids); a failed step degrades, never loses text.
async function diarize(audio) {
  const total = audio.length / SR;
  let parts = [{ start: 0, end: total, speaker: 0 }];
  const { processor, model } = SegmentationPipeline;
  if (processor && model) {
    try {
      const { logits } = await model(await processor(audio));
      parts = speakerParts(processor.post_process_speaker_diarization(logits, audio.length)[0], total);
    } catch (error) {
      console.error("Speaker segmentation failed", error);
    }
  }
  // one voice print per local speaker, from all of their parts: longer audio matches better
  const ids = new Map();
  for (const local of new Set(parts.map((p) => p.speaker))) {
    const pieces = parts.filter((p) => p.speaker === local).map((p) => slice(audio, p));
    const clip = new Float32Array(pieces.reduce((n, x) => n + x.length, 0));
    pieces.reduce((at, x) => (clip.set(x, at), at + x.length), 0);
    try {
      const [processor, model] = await SpeakerVerificationPipeline.getInstance();
      const { last_hidden_state } = await model(await processor(clip));
      ids.set(local, grouper.assign(last_hidden_state.data, clip.length / SR));
    } catch (error) {
      console.error("Speaker identification failed", error);
      ids.set(local, null);
    }
  }
  return mergeAdjacent(parts.map((p) => ({ ...p, speaker: ids.get(p.speaker) })));
}

let processing = false;
let audioQueue = []; // Initialize the audio queue
let useDiarization = false;
const SPEAKER_THRESHOLD = 0.5; // tuned by ear on a real call
let grouper = null;

// One decoder step from <|startoftranscript|>; transformers.js itself falls back to English when no language is given.
async function detectLanguage(asr, audio) {
  const { lang_to_id, decoder_start_token_id } = asr.model.generation_config;
  const { input_features } = await asr.processor(audio);
  const decoder_input_ids = new Tensor("int64", [BigInt(decoder_start_token_id)], [1, 1]);
  const { logits } = await asr.model({ input_features, decoder_input_ids });
  return pickLanguage(logits.data, lang_to_id);
}

async function generate({ audio, language = 'auto', source = 'other' }) {
  audioQueue.push({ audio, language, source });
  if (!processing) {
    processAudioQueue();
  }
}

let drainRequested = false;
let epoch = 0; // bumped by every unload message so a superseded load never starts processing
let inflight = Promise.resolve();
let modelReady = false; // set only after warm-up and speaker-verification load

function postDrainedIfIdle() {
  if (drainRequested && !processing && audioQueue.length === 0) {
    drainRequested = false;
    self.postMessage({ status: "drained" });
  }
}

function drain() {
  drainRequested = true;
  postDrainedIfIdle();
}

async function processAudioQueue() {
  // speech sent while the model loads waits here; load() restarts the queue
  if (!modelReady) {
    return;
  }
  if (audioQueue.length === 0 || processing) {
    return;
  }

  processing = true;
  let finish;
  inflight = new Promise((r) => (finish = r));
  const { audio, language, source } = audioQueue.shift();
  let parts = [{ start: 0, end: audio.length / SR, speaker: useDiarization && source === "you" ? "you" : null }];
  let i = 0; // the part being transcribed
  // next: ms from the clip's start to the following part; omitted on the part that closes the clip
  const segmentEnd = (part, next) => ({
    status: "segment_end",
    speaker_id: part.speaker,
    voice: typeof part.speaker === "number" ? grouper.voice(part.speaker) : undefined,
    ...(next && { next: Math.round(next.start * 1000) }),
  });

  self.postMessage({ status: "start" });

  try {
    if (useDiarization && source !== "you") parts = await diarize(audio);

    const [asr, entry] = AutomaticSpeechRecognitionPipeline.getInstance();

    const callback_function = (output) => {
      self.postMessage({
        status: "update",
        output,
      });
    };

    const streamer = new TextStreamer(asr.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function,
    });

    // English-only models error when given a language
    const lang = !entry.multilingual ? undefined : language === "auto" ? await detectLanguage(asr, audio) : language;
    for (; i < parts.length; i++) {
      const audioPart = slice(audio, parts[i]);
      await asr(audioPart, {
        language: lang,
        max_new_tokens: maxNewTokens(audioPart.length),
        streamer,
      });
      if (i < parts.length - 1) self.postMessage(segmentEnd(parts[i], parts[i + 1]));
    }
  } catch (error) {
    self.postMessage({ status: "error", error: error.message, stack: error.stack });
  } finally {
    // exactly one closing segment_end per generate, errors included; parts after an error are dropped
    self.postMessage(segmentEnd(parts[Math.min(i, parts.length - 1)]));
    processing = false;
    finish();
    if (audioQueue.length > 0) {
      processAudioQueue();
    } else {
      postDrainedIfIdle();
    }
  }
}

// only download failures get the "not downloaded yet" wording
const onLoadFail = (e) => { throw new Error(loadErrorMessage(e, navigator.onLine), { cause: e }); };

async function load({ modelName, enableDiarization, loadId } = null) {
  modelReady = false;
  const myEpoch = epoch;
  // set up front: a failed load is retried without unload(), so stale state would leak
  useDiarization = !!enableDiarization;
  grouper = enableDiarization ? createSpeakerGrouper({ threshold: SPEAKER_THRESHOLD }) : null;
  try {
    const [asr] =
      // pipeline() emits its own 'ready'; only ours (after warmup) may tell the app to start sending audio
      await AutomaticSpeechRecognitionPipeline.loadModel(x => x.status !== 'ready' && self.postMessage(x), modelName).catch(onLoadFail)

    // 1 s of silence compiles the WebGPU shaders before real audio arrives
    await asr(new Float32Array(16000), { max_new_tokens: 1 });

    if (enableDiarization) {
      // Load speaker verification
      const [verificationProcessor, verificationModel] = await SpeakerVerificationPipeline.getInstance(x => self.postMessage(x)).catch(onLoadFail); 
      const verificationInputs = await verificationProcessor(new Float32Array(16000 * 1));
      await verificationModel(verificationInputs)
      // optional: without it (e.g. offline before its first download) clips just aren't split by speaker
      try {
        const [segProcessor, segModel] = await SegmentationPipeline.getInstance(x => self.postMessage(x));
        await segModel(await segProcessor(new Float32Array(16000)));
      } catch (error) {
        console.warn("Speaker segmentation unavailable; clips won't be split by speaker", error);
      }
    }

    self.postMessage({ status: "ready", loadId });
    if (myEpoch === epoch) {
      modelReady = true;
      processAudioQueue();
    }
  } catch (error) {
    self.postMessage({ status: "error", loadId, error: `Model load/warmup failed: ${error.message}`, stack: error.stack });
  }
}

async function unload() {
  await inflight; // never dispose the model under a running inference
  useDiarization = false;
  grouper = null;
  try {
    try {
      await SpeakerVerificationPipeline.unloadModel();
    } finally {
      await SegmentationPipeline.unloadModel();
    }
  } finally {
    await AutomaticSpeechRecognitionPipeline.unloadModel();
  }
}

// load/unload must not interleave; generate and drain stay synchronous
let lifecycle = Promise.resolve();

self.addEventListener("message", async (e) => {
  const { type, data } = e.data; // Changed modelName to modelSlug

  switch (type) {
    case "load":
      lifecycle = lifecycle.then(() => load({ ...data }));
      break;
    case "unload":
      // drop queued speech now, so audio sent after this message belongs to the next load
      epoch++;
      modelReady = false;
      audioQueue = [];
      drainRequested = false;
      // a failed unload must not wedge the chain: later loads still have to run
      lifecycle = lifecycle.then(unload).catch((e) => console.error('unload failed', e));
      break;
    case "drain":
      drain();
      break;
    case "generate":
      await generate({ ...data });
      break;
    default:
      console.warn(`Worker received unknown message type: ${type}`);
      break;
  }
});
