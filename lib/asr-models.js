// Speech-recognition models the app can run. Adding a model = adding an entry here,
// as long as transformers.js's 'automatic-speech-recognition' pipeline supports it.
// dtype keys are the ONNX file names in the repo's onnx/ folder; omit to use the repo default.
const q4 = { encoder_model: "q4", decoder_model_merged: "q4" };

export const ASR_MODELS = [
  {
    id: "moonshine_base",
    label: "Moonshine Base",
    repo: "onnx-community/moonshine-base-ONNX",
    dtype: { encoder_model: "fp32", decoder_model_merged: "q4" },
    multilingual: false,
    size: "154 MB",
    performance: "Lightest",
  },
  { id: "whisper_base_q4", label: "Whisper Base q4", repo: "onnx-community/whisper-base", dtype: q4, multilingual: true, size: "143 MB", performance: "Lightest" },
  {
    id: "whisper_base_f32",
    label: "Whisper Base f32",
    repo: "onnx-community/whisper-base",
    dtype: { encoder_model: "fp32", decoder_model_merged: "fp32" },
    multilingual: true,
    size: "291 MB",
    performance: "Light",
  },
  { id: "whisper_small_q4", label: "Whisper Small q4", repo: "onnx-community/whisper-small", dtype: q4, multilingual: true, size: "295 MB", performance: "Heavy" },
  { id: "whisper_distil_small", label: "Whisper Distil Small", repo: "distil-whisper/distil-small.en", multilingual: false, size: "665 MB", performance: "Heavy" },
  { id: "whisper_distil_medium", label: "Whisper Distil Medium", repo: "distil-whisper/distil-medium.en", multilingual: false, size: "1.6 GB", performance: "Heavy" },
  {
    id: "whisper_large_v3_turbo_q4",
    label: "Whisper Large v3 Turbo q4",
    repo: "onnx-community/whisper-large-v3-turbo",
    dtype: q4,
    multilingual: true,
    size: "759 MB",
    performance: "Heaviest",
  },
];

export const DEFAULT_ASR_MODEL = "moonshine_base";

export const getAsrModel = (id) =>
  ASR_MODELS.find((m) => m.id === id) ?? ASR_MODELS.find((m) => m.id === DEFAULT_ASR_MODEL);

// Always passed to the pipeline: its Moonshine default is floor(seconds) * 6, i.e. 0 for sub-second clips.
// ~13 tokens/s is generous for speech and still stops runaway repetition.
export const maxNewTokens = (samples, sampleRate = 16000) =>
  Math.min(512, Math.ceil((samples / sampleRate) * 13) + 10);

// Model id from saved settings.stt; saves from before the registry used stt.whisperModel.
export const savedModelId = (stt) => getAsrModel(stt?.model ?? stt?.whisperModel).id;

// Whisper's language codes, in its own order (transformers.js common_whisper.js); UI labels come from Intl.DisplayNames.
export const ASR_LANGUAGES =
  "en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su".split(" ");

// Language detection: the code whose <|xx|> token scores highest in the first decoder step's logits.
export function pickLanguage(scores, langToId) {
  let best = null;
  for (const [token, id] of Object.entries(langToId)) {
    if (best === null || scores[id] > scores[langToId[best]]) best = token;
  }
  return best.slice(2, -2);
}
