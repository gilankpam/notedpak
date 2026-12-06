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

// The editable part of the notes request; the title, time and transcript are always added after it.
export const DEFAULT_NOTES_PROMPT = `Summarize the following meeting transcript concisely, focusing on key decisions, action items, and important discussions.
Write the notes in markdown with exactly these headings, in this order:
## Overview
## Decisions
## Action items
## Next steps

Under "## Action items", write each item as "- [ ] task (owner)"; add the owner in parentheses only if the transcript names one.
Keep it concise and professional; leave out unnecessary details.`;

export function notesUserMessage(prompt, meetingTitle, transcriptionText) {
  let msg = `${prompt}\n\nCurrent time is ${new Date()}.`;
  if (meetingTitle?.trim()) msg += `\nThe title of this meeting is "${meetingTitle}".`;
  return `${msg}\n\nHere is the transcript:\n"${transcriptionText}"`;
}

export const titleMessages = (notesMarkdown) => [
  { role: "system", content: "You name meetings." },
  { role: "user", content: `Write a short title (3–8 words) for these meeting notes, in the same language as the notes. Reply with the title only.\n\n${notesMarkdown}` },
];

// Models wrap titles in markdown, labels or quotes, and local Qwen may emit an empty think block.
export function cleanTitle(text) {
  const line = text.replace(/<think>[\s\S]*?<\/think>/g, "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const unwrap = (t) => t.replace(/^[*"'`]+|[*"'`]+$/g, "").trim();
  return unwrap(unwrap(line.replace(/^#+\s*/, "")).replace(/^title:\s*/i, "")).slice(0, 80).trim();
}
