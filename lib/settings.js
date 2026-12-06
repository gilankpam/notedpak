import { ASR_LANGUAGES, DEFAULT_ASR_MODEL, savedModelId } from "./asr-models.js";
import { NOTES_MODELS, DEFAULT_NOTES_MODEL, DEFAULT_NOTES_PROMPT } from "./notes-models.js";

export const SETTINGS_KEY = "notedPakSettings";

export const LOCAL_NOTES_MODELS = NOTES_MODELS;

export const DEFAULT_SETTINGS = {
  stt: { model: DEFAULT_ASR_MODEL, language: "auto", enableDiarization: false },
  llm: {
    type: "local",
    localModel: DEFAULT_NOTES_MODEL,
    prompt: DEFAULT_NOTES_PROMPT,
    openai: { apiToken: "", baseUrl: "https://api.openai.com/v1", modelName: "gpt-4" },
  },
};

const str = (v, fallback) => (typeof v === "string" ? v : fallback);

export function normalizeSettings(raw) {
  const stt = raw?.stt ?? {};
  const llm = raw?.llm ?? {};
  const openai = llm.openai ?? {};
  const d = DEFAULT_SETTINGS.llm.openai;
  return {
    stt: {
      model: savedModelId(stt),
      language: ASR_LANGUAGES.includes(stt.language) ? stt.language : "auto",
      enableDiarization: Boolean(stt.enableDiarization),
    },
    llm: {
      type: llm.type === "openai" ? "openai" : "local",
      localModel: LOCAL_NOTES_MODELS.some((m) => m.id === llm.localModel) ? llm.localModel : DEFAULT_SETTINGS.llm.localModel,
      prompt: typeof llm.prompt === "string" && llm.prompt.trim() ? llm.prompt : DEFAULT_NOTES_PROMPT,
      openai: {
        apiToken: str(openai.apiToken, d.apiToken),
        baseUrl: str(openai.baseUrl, d.baseUrl),
        modelName: str(openai.modelName, d.modelName),
      },
    },
  };
}

export function loadSettings() {
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY)));
  } catch {
    return normalizeSettings(null);
  }
}

export const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

export const notesModelLabel = (s) =>
  s.llm.type === "openai" ? s.llm.openai.modelName : LOCAL_NOTES_MODELS.find((m) => m.id === s.llm.localModel).label;

export function notesModelWhere(s) {
  if (s.llm.type !== "openai") return "Runs on this device with WebGPU";
  try {
    return `Sent to ${new URL(s.llm.openai.baseUrl).host}`;
  } catch {
    return "Sent to your API";
  }
}

export async function checkWebGPU() {
  if (typeof navigator === "undefined" || !navigator.gpu) {
    return { ok: false, message: "WebGPU is not supported by this browser. Local model disabled." };
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return adapter
      ? { ok: true, message: "WebGPU is supported." }
      : { ok: false, message: "WebGPU is available but no adapter found. Local model disabled." };
  } catch (e) {
    return { ok: false, message: `WebGPU not supported: ${e.message || "Unknown error"}. Local model disabled.` };
  }
}
