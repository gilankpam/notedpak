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

test("maxNewTokens never drops sub-second clips and caps long ones", async () => {
  const { maxNewTokens } = await import("./asr-models.js");
  assert.ok(maxNewTokens(8000) >= 10); // 0.5 s: pipeline's Moonshine default would be 0
  assert.equal(maxNewTokens(16000 * 10), 140); // 10 s → 13 tok/s + 10
  assert.equal(maxNewTokens(16000 * 120), 512); // capped
});

test("savedModelId reads new and old-format saves", async () => {
  const { savedModelId } = await import("./asr-models.js");
  assert.equal(savedModelId({ model: "whisper_small_q4" }), "whisper_small_q4");
  assert.equal(savedModelId({ whisperModel: "whisper_base_q4" }), "whisper_base_q4"); // pre-registry save
  assert.equal(savedModelId({ whisperModel: "gone_model" }), "moonshine_base");
  assert.equal(savedModelId(undefined), "moonshine_base");
});
