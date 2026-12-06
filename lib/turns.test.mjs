import test from "node:test";
import assert from "node:assert/strict";
import { createTurnBuffer, smartTurnInput, MAX_TURN_SAMPLES, SMART_TURN_SAMPLES } from "./turns.js";

const clip = (n, v = 1) => new Float32Array(n).fill(v);
const setup = (answers, waitMs = 10) => {
  const sent = [];
  const t = createTurnBuffer({ check: async () => answers.shift(), send: (p) => sent.push(p.length), waitMs });
  return { t, sent };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("an unfinished clip is held and joined with the next one", async () => {
  const { t, sent } = setup([false, true]);
  await t.speechEnd(clip(100));
  assert.deepEqual(sent, []);
  t.speechStart();
  await t.speechEnd(clip(50));
  assert.deepEqual(sent, [150]);
});
test("an unfinished turn is sent after the wait if nobody speaks", async () => {
  const { t, sent } = setup([false]);
  await t.speechEnd(clip(100));
  await sleep(30);
  assert.deepEqual(sent, [100]);
});
test("speech starting during the wait cancels it", async () => {
  const { t, sent } = setup([false]);
  await t.speechEnd(clip(100));
  t.speechStart();
  await sleep(30);
  assert.deepEqual(sent, []);
  t.flush();
  assert.deepEqual(sent, [100]);
});
test("a check that returns after speech resumed is ignored", async () => {
  let answer;
  const sent = [];
  const t = createTurnBuffer({ check: () => new Promise((r) => (answer = r)), send: (p) => sent.push(p.length) });
  const pending = t.speechEnd(clip(100));
  t.speechStart();
  answer(true);
  await pending;
  assert.deepEqual(sent, []);
});
test("a long turn is sent without asking", async () => {
  const { t, sent } = setup([]);
  await t.speechEnd(clip(MAX_TURN_SAMPLES));
  assert.deepEqual(sent, [MAX_TURN_SAMPLES]);
});
test("flush with nothing held sends nothing", () => {
  const { t, sent } = setup([]);
  t.flush();
  assert.deepEqual(sent, []);
});
test("smart turn input keeps the last 8 s, pads at the start, and is normalized", () => {
  const short = smartTurnInput(clip(1000, 0.5));
  assert.equal(short.length, SMART_TURN_SAMPLES);
  assert.ok(short[0] < 0 && short.at(-1) > 0); // padding below the mean, audio above
  const mean = short.reduce((a, b) => a + b) / short.length;
  assert.ok(Math.abs(mean) < 1e-3);
  const long = new Float32Array(SMART_TURN_SAMPLES + 10);
  long.set(clip(SMART_TURN_SAMPLES, 1), 10); // first 10 samples (0) must be dropped
  const kept = smartTurnInput(long);
  assert.ok(kept.every((x) => x === kept[0]));
});
