import test from "node:test";
import assert from "node:assert/strict";
import { NOTES_MODELS, DEFAULT_NOTES_MODEL, getNotesModel, tooLongMessage, notesDtype } from "./notes-models.js";

test("only Qwen3.5 2B runs in f16; the others break or ignore the format with f16 on WebGPU", () => {
  assert.equal(notesDtype(getNotesModel("qwen3.5-0.8b"), true), "q4");
  assert.equal(notesDtype(getNotesModel("lfm2.5-1.2b"), true), "q4");
  assert.equal(notesDtype(getNotesModel("qwen3.5-2b"), true), "q4f16");
  assert.equal(notesDtype(getNotesModel("qwen3.5-2b"), false), "q4");
});

test("three sizes, default small", () => {
  assert.deepEqual(NOTES_MODELS.map((m) => m.id), ["qwen3.5-0.8b", "lfm2.5-1.2b", "qwen3.5-2b"]);
  assert.equal(DEFAULT_NOTES_MODEL, "qwen3.5-0.8b");
  assert.equal(getNotesModel("nope").id, "qwen3.5-0.8b");
  assert.equal(getNotesModel("lfm2.5-1.2b").repo, "LiquidAI/LFM2.5-1.2B-Instruct-ONNX");
});
test("length guard", () => {
  const m = getNotesModel("qwen3.5-0.8b");
  assert.equal(tooLongMessage(m, m.maxPromptTokens), null);
  assert.match(tooLongMessage(m, m.maxPromptTokens + 1), /too long for Qwen3\.5 0\.8B/);
  assert.match(tooLongMessage(m, m.maxPromptTokens + 1), /bigger model|API/);
});
