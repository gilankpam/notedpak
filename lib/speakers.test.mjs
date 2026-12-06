import test from "node:test";
import assert from "node:assert/strict";
import { createSpeakerGrouper } from "./speakers.js";

test("first clip is speaker 0, a different voice is speaker 1, scale does not matter", () => {
  const g = createSpeakerGrouper({ threshold: 0.75 });
  assert.equal(g.assign([2, 0], 2), 0);
  assert.equal(g.assign([10, 0], 2), 0);
  assert.equal(g.assign([0, 1], 2), 1);
  assert.equal(g.assign([0, 3], 2), 1);
});
test("a short clip never creates a speaker once one exists", () => {
  const g = createSpeakerGrouper({ threshold: 0.75 });
  assert.equal(g.assign([1, 0], 2), 0);
  assert.equal(g.assign([0, 1], 0.5), 0);
});
test("a short first clip still creates speaker 0", () => {
  assert.equal(createSpeakerGrouper({ threshold: 0.75 }).assign([1, 0], 0.3), 0);
});
test("a short clip does not move its speaker's average", () => {
  const g = createSpeakerGrouper({ threshold: 0.9 });
  g.assign([1, 0], 2);
  g.assign([0, 1], 0.5); // forced onto 0; must not pull 0 towards [0,1]
  assert.equal(g.assign([0.95, 0.31], 2), 0); // cos 0.95 to [1,0]; 0.89 if the short clip had been averaged in
});
test("matches update the running average", () => {
  const g = createSpeakerGrouper({ threshold: 0.75 });
  g.assign([1, 0], 2);
  assert.equal(g.assign([0.8, 0.6], 2), 0);
  assert.equal(g.assign([0.6, 0.8], 2), 0); // cos 0.6 to [1,0] alone, ~0.82 to the average
});
test("voice() returns the unit average and the seconds averaged in", () => {
  const g = createSpeakerGrouper({ threshold: 0.75 });
  g.assign([2, 0], 2);
  g.assign([0.8, 0.6], 1.5);
  const v = g.voice(0);
  assert.equal(v.seconds, 3.5);
  assert.ok(Math.abs(Math.hypot(...v.print) - 1) < 1e-9);
  assert.ok(v.print[0] > v.print[1]);
});
test("a short forced clip adds no seconds", () => {
  const g = createSpeakerGrouper({ threshold: 0.75 });
  g.assign([1, 0], 2);
  g.assign([0, 1], 0.5);
  assert.equal(g.voice(0).seconds, 2);
});
