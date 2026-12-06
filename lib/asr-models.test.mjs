import { test } from "node:test";
import assert from "node:assert/strict";
import { ASR_MODELS, DEFAULT_ASR_MODEL, getAsrModel } from "./asr-models.js";

test("getAsrModel returns the matching entry", () => {
  assert.equal(getAsrModel("whisper_small_q4").repo, "onnx-community/whisper-small");
});

test("getAsrModel falls back to Moonshine Base for missing or unknown ids", () => {
  assert.equal(DEFAULT_ASR_MODEL, "moonshine_base");
  assert.equal(getAsrModel(undefined).id, "moonshine_base");
  assert.equal(getAsrModel("nope").id, "moonshine_base");
});

test("every entry is complete and ids are unique", () => {
  assert.equal(new Set(ASR_MODELS.map((m) => m.id)).size, ASR_MODELS.length);
  for (const m of ASR_MODELS) {
    assert.equal(typeof m.multilingual, "boolean", m.id);
    for (const key of ["repo", "label", "size", "performance"]) assert.ok(m[key], `${m.id}.${key}`);
  }
});

test("English-only models are flagged so no language is passed to them", () => {
  for (const id of ["moonshine_base", "whisper_distil_small", "whisper_distil_medium"]) {
    assert.equal(getAsrModel(id).multilingual, false, id);
  }
  assert.equal(getAsrModel("whisper_large_v3_turbo_q4").multilingual, true);
});
