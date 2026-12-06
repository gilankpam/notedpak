// Local notes models (WebGPU). Adding a model = adding an entry here.
// maxPromptTokens: longest transcript prompt the model is allowed to read.
// f16: model gives correct output with q4f16 on WebGPU (checked on an Intel Xe GPU, Dec 2026).
// Qwen3.5 0.8B outputs "!!!!" with f16 math and LFM2.5 drops the requested format, so both use q4.
export const NOTES_MODELS = [
  { id: "qwen3.5-0.8b", label: "Qwen3.5 0.8B", hint: "Small · 551 MB", size: "551 MB", repo: "onnx-community/Qwen3.5-0.8B-Text-ONNX", maxPromptTokens: 12000, f16: false },
  { id: "lfm2.5-1.2b", label: "LFM2.5 1.2B", hint: "Medium · 850 MB", size: "850 MB", repo: "LiquidAI/LFM2.5-1.2B-Instruct-ONNX", maxPromptTokens: 12000, f16: false },
  { id: "qwen3.5-2b", label: "Qwen3.5 2B", hint: "Big · 1.4 GB", size: "1.4 GB", repo: "onnx-community/Qwen3.5-2B-ONNX", maxPromptTokens: 12000, f16: true },
];

// q4f16 also needs f16 shaders on the GPU; without them ORT fails (e.g. on Gather).
export const notesDtype = (entry, gpuHasF16) => (entry.f16 && gpuHasF16 ? "q4f16" : "q4");

export const DEFAULT_NOTES_MODEL = "qwen3.5-0.8b";

export const getNotesModel = (id) =>
  NOTES_MODELS.find((m) => m.id === id) ?? NOTES_MODELS.find((m) => m.id === DEFAULT_NOTES_MODEL);

export const tooLongMessage = (entry, promptTokens) =>
  promptTokens > entry.maxPromptTokens
    ? `This meeting is too long for ${entry.label} to write notes. Try a bigger model or the API option. The transcript is saved.`
    : null;
