import test from "node:test";
import assert from "node:assert/strict";
import { speakerParts, mergeAdjacent } from "./segments.js";

const S = (id, start, end) => ({ id, start, end });

test("single speaker covers the whole clip", () => {
  assert.deepEqual(speakerParts([S(0, 0, 0.3), S(1, 0.3, 4.1), S(0, 4.1, 5)], 5), [{ start: 0, end: 5, speaker: 1 }]);
});
test("no speech or only overlap gives one part", () => {
  assert.deepEqual(speakerParts([S(0, 0, 2)], 2), [{ start: 0, end: 2, speaker: 0 }]);
  assert.deepEqual(speakerParts([S(4, 0, 2)], 2), [{ start: 0, end: 2, speaker: 0 }]);
  assert.deepEqual(speakerParts([], 2), [{ start: 0, end: 2, speaker: 0 }]);
});
test("back-to-back speakers split mid-gap and stay contiguous", () => {
  const p = speakerParts([S(1, 0.1, 3), S(0, 3, 3.2), S(2, 3.2, 6), S(0, 6, 6.5)], 6.5);
  assert.deepEqual(p, [{ start: 0, end: 3.1, speaker: 1 }, { start: 3.1, end: 6.5, speaker: 2 }]);
});
test("overlap between speakers does not add a part", () => {
  const p = speakerParts([S(1, 0, 3), S(4, 3, 3.4), S(2, 3.4, 6)], 6);
  assert.deepEqual(p.map((x) => x.speaker), [1, 2]);
  assert.equal(p[0].end, 3.2);
});
test("a short blip of another speaker is absorbed", () => {
  assert.deepEqual(speakerParts([S(1, 0, 2), S(2, 2, 2.3), S(1, 2.3, 5)], 5), [{ start: 0, end: 5, speaker: 1 }]);
});
test("A B A keeps three parts", () => {
  assert.deepEqual(speakerParts([S(1, 0, 2), S(2, 2, 4), S(1, 4, 6)], 6).map((x) => x.speaker), [1, 2, 1]);
});
test("mergeAdjacent joins equal neighbours only", () => {
  const p = [{ start: 0, end: 1, speaker: 0 }, { start: 1, end: 2, speaker: 0 }, { start: 2, end: 3, speaker: 1 }];
  assert.deepEqual(mergeAdjacent(p), [{ start: 0, end: 2, speaker: 0 }, { start: 2, end: 3, speaker: 1 }]);
});
