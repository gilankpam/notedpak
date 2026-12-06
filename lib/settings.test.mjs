import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, normalizeSettings, notesModelLabel, notesModelWhere } from "./settings.js";
import { DEFAULT_NOTES_PROMPT } from "./notes-models.js";

test("missing or garbage settings give the defaults", () => {
  for (const raw of [null, undefined, "x", 42, {}]) assert.deepEqual(normalizeSettings(raw), DEFAULT_SETTINGS);
});
test("old stt.whisperModel saves migrate to stt.model", () => {
  assert.equal(normalizeSettings({ stt: { whisperModel: "whisper_small_q4" } }).stt.model, "whisper_small_q4");
});
test("unknown model ids fall back", () => {
  const s = normalizeSettings({ stt: { model: "nope" }, llm: { type: "weird", localModel: "llama-3.1-8b" } });
  assert.equal(s.stt.model, "moonshine_base");
  assert.equal(s.llm.type, "local");
  assert.equal(s.llm.localModel, "qwen3.5-0.8b");
});
test("old saved notes model ids fall back", () => {
  assert.equal(normalizeSettings({ llm: { localModel: "smollm2-1.7b" } }).llm.localModel, "qwen3.5-0.8b");
});
test("partial openai settings keep defaults for missing fields", () => {
  const s = normalizeSettings({ llm: { type: "openai", openai: { apiToken: "sk-1" } } });
  assert.deepEqual(s.llm.openai, { apiToken: "sk-1", baseUrl: "https://api.openai.com/v1", modelName: "gpt-4" });
});
test("notes model label and where", () => {
  const api = normalizeSettings({ llm: { type: "openai", openai: { baseUrl: "https://api.groq.com/openai/v1", modelName: "llama-3.3-70b" } } });
  assert.equal(notesModelLabel(DEFAULT_SETTINGS), "Qwen3.5 0.8B");
  assert.equal(notesModelWhere(DEFAULT_SETTINGS), "Runs on this device with WebGPU");
  assert.equal(notesModelLabel(api), "llama-3.3-70b");
  assert.equal(notesModelWhere(api), "Sent to api.groq.com");
  assert.equal(notesModelWhere(normalizeSettings({ llm: { type: "openai", openai: { baseUrl: "not a url" } } })), "Sent to your API");
});
test("speech language defaults to auto and keeps only known codes", () => {
  assert.equal(DEFAULT_SETTINGS.stt.language, "auto");
  assert.equal(normalizeSettings({ stt: { language: "id" } }).stt.language, "id");
  assert.equal(normalizeSettings({ stt: { language: "klingon" } }).stt.language, "auto");
});
test("notes prompt defaults to the built-in one and blank falls back", () => {
  assert.equal(DEFAULT_SETTINGS.llm.prompt, DEFAULT_NOTES_PROMPT);
  assert.equal(normalizeSettings({ llm: { prompt: "Bullet points only." } }).llm.prompt, "Bullet points only.");
  for (const prompt of ["", "   ", 42]) assert.equal(normalizeSettings({ llm: { prompt } }).llm.prompt, DEFAULT_NOTES_PROMPT);
});
