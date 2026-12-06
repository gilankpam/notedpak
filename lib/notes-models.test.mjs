import test from "node:test";
import assert from "node:assert/strict";
import { NOTES_MODELS, DEFAULT_NOTES_MODEL, DEFAULT_NOTES_PROMPT, getNotesModel, tooLongMessage, notesDtype, notesUserMessage, cleanTitle, titleMessages } from "./notes-models.js";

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
test("notes message: prompt, then title and transcript", () => {
  const msg = notesUserMessage("Bullet points only.", "Standup", "hello there");
  assert.ok(msg.startsWith("Bullet points only."));
  assert.match(msg, /The title of this meeting is "Standup"\./);
  assert.match(msg, /Here is the transcript:\n"hello there"$/);
  assert.doesNotMatch(notesUserMessage("p", "  ", "t"), /title/);
});
test("default notes prompt asks for the four headings", () => {
  for (const h of ["## Overview", "## Decisions", "## Action items", "## Next steps"]) assert.ok(DEFAULT_NOTES_PROMPT.includes(h));
});

test("cleanTitle strips markdown, labels, quotes, think blocks and extra lines", () => {
  assert.equal(cleanTitle("# Q3 Budget Review"), "Q3 Budget Review");
  assert.equal(cleanTitle('Title: "Hiring Plan Sync"'), "Hiring Plan Sync");
  assert.equal(cleanTitle("**Launch Retro**\n\nSome explanation"), "Launch Retro");
  assert.equal(cleanTitle("<think>\n\n</think>\n\nRoadmap Planning"), "Roadmap Planning");
  assert.equal(cleanTitle("  \n "), "");
  assert.equal(cleanTitle("x".repeat(200)).length, 80);
});

test("titleMessages puts the notes in the user message and asks for the title only", () => {
  const msgs = titleMessages("## Overview\nWe agreed on X.");
  assert.equal(msgs.at(-1).role, "user");
  assert.match(msgs.at(-1).content, /We agreed on X\./);
  assert.match(msgs.at(-1).content, /3.8 words/);
  assert.match(msgs.at(-1).content, /same language/);
});

test("cleanTitle strips a Title: label wrapped in bold or quotes", () => {
  assert.equal(cleanTitle("**Title:** Launch Retro"), "Launch Retro");
  assert.equal(cleanTitle('"Title: Launch Retro"'), "Launch Retro");
});
