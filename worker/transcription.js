import {
  pipeline,
  AutoProcessor,
  AutoModel,
  TextStreamer,
  cos_sim,
  env
} from "@huggingface/transformers";
import { getAsrModel, maxNewTokens } from "../lib/asr-models.js";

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
    this.asr = await pipeline('automatic-speech-recognition', entry.repo, {
      dtype: entry.dtype,
      device: "webgpu",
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
  static model_id = "Xenova/wavlm-base-plus-sv";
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

let processing = false;
let audioQueue = []; // Initialize the audio queue
let useDiarization = false;
let speakerEmbeddings = [];
const SIMILARITY_THRESHOLD = 0.7; // Threshold for considering embeddings as same speaker

function getSpeakerId(newEmbeddings) {
  if (speakerEmbeddings.length === 0) {
    speakerEmbeddings.push(newEmbeddings);
    return 0; // First speaker
  }

  let bestMatchSpeakerId = -1;
  let highestSimilarity = -1;

  for (let i = 0; i < speakerEmbeddings.length; i++) {
    const existingEmbedding = speakerEmbeddings[i];
    const similarity = cos_sim(existingEmbedding, newEmbeddings);

    if (similarity > highestSimilarity) {
      highestSimilarity = similarity;
      if (similarity >= SIMILARITY_THRESHOLD) {
        bestMatchSpeakerId = i;
      }
    }
  }

  if (bestMatchSpeakerId !== -1) {
    // Found a sufficiently similar speaker
    return bestMatchSpeakerId;
  } else {
    // No existing speaker is similar enough, add as a new speaker
    speakerEmbeddings.push(newEmbeddings);
    return speakerEmbeddings.length - 1; // New speaker ID
  }
}

async function generate({ audio, language = 'en'}) {
  audioQueue.push({ audio, language });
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
  const { audio, language } = audioQueue.shift();

  self.postMessage({ status: "start" });

  try {
    let speaker_id = null;

    if (useDiarization) {
      // Get speaker verification first
      const [verificationProcessor, verificationModel] = await SpeakerVerificationPipeline.getInstance();
      // Use a slice of the audio for speaker ID, ensuring it's not longer than the audio itself
      const audioSliceForSpeakerId = audio.length >= 2 * 16000 ? audio.slice(16000, 2 * 16000) : audio;
      const verificationInputs = await verificationProcessor(audioSliceForSpeakerId);
      const { embeddings } = await verificationModel(verificationInputs);
      speaker_id = getSpeakerId(embeddings.data);
    }

    const [asr, entry] = AutomaticSpeechRecognitionPipeline.getInstance();

    const callback_function = (output) => {
      self.postMessage({
        status: "update",
        output,
        speaker_id 
      });
    };

    const streamer = new TextStreamer(asr.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function,
    });

    await asr(audio, {
      // English-only models error when given a language
      language: entry.multilingual ? language || "en" : undefined,
      max_new_tokens: maxNewTokens(audio.length),
      streamer,
    });
  } catch (error) {
    self.postMessage({ status: "error", error: error.message, stack: error.stack });
  } finally {
    // exactly one segment_end per generate, errors included
    self.postMessage({ status: "segment_end" });
    processing = false;
    finish();
    if (audioQueue.length > 0) {
      processAudioQueue();
    } else {
      postDrainedIfIdle();
    }
  }
}

async function load({ modelName, enableDiarization, loadId } = null) {
  modelReady = false;
  const myEpoch = epoch;
  try {
    const [asr] =
      // pipeline() emits its own 'ready'; only ours (after warmup) may tell the app to start sending audio
      await AutomaticSpeechRecognitionPipeline.loadModel(x => x.status !== 'ready' && self.postMessage(x), modelName)

    // 1 s of silence compiles the WebGPU shaders before real audio arrives
    await asr(new Float32Array(16000), { max_new_tokens: 1 });

    if (enableDiarization) {
      useDiarization = enableDiarization;
      // Load speaker verification
      const [verificationProcessor, verificationModel] = await SpeakerVerificationPipeline.getInstance(x => self.postMessage(x)); 
      const verificationInputs = await verificationProcessor(new Float32Array(16000 * 1));
      await verificationModel(verificationInputs)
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
  speakerEmbeddings = [];
  try {
    await SpeakerVerificationPipeline.unloadModel();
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
