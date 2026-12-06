import test from "node:test";
import assert from "node:assert/strict";
import { matchVoice, findVoiceByName, nameSpeaker, updateSpeaker, VOICE_THRESHOLD, MIN_MATCH_SECONDS } from "./voices.js";

const id = () => "new";
const A = { id: "A", name: "Ana", sum: [1, 0], count: 1 };
const B = { id: "B", name: "Budi", sum: [0, 1], count: 1 };

test("constants match the spec", () => {
  assert.equal(VOICE_THRESHOLD, 0.5);
  assert.equal(MIN_MATCH_SECONDS, 3);
});
test("matchVoice picks the closest voice above the threshold", () => {
  assert.equal(matchVoice([0.9, 0.1], [A, B], 0.5).id, "A");
  assert.equal(matchVoice([-1, 0], [A, B], 0.5), null);
  assert.equal(matchVoice([1, 0], [], 0.5), null);
});
test("zero voice never matches", () => {
  assert.equal(matchVoice([1, 0], [{ id: "Z", name: "Z", sum: [0, 0], count: 0 }], 0.5), null);
});
test("findVoiceByName is trimmed and case-insensitive", () => {
  assert.equal(findVoiceByName([A, B], "  budi "), B);
  assert.equal(findVoiceByName([A, B], "Sari"), undefined);
});
test("name match is trimmed and case-insensitive", () => {
  const { entry, changed } = nameSpeaker({ print: [1, 0] }, "  budi ", [A, B], id);
  assert.equal(entry.name, "Budi");
  assert.equal(entry.voiceId, "B");
  assert.equal(changed.length, 1);
  assert.equal(changed[0].count, 2);
  assert.deepEqual(changed[0].sum, [1, 1]);
});
test("naming creates a voice and learns the print", () => {
  const { entry, changed } = nameSpeaker({ print: [1, 0] }, "Sari", [], id);
  assert.deepEqual(changed, [{ id: "new", name: "Sari", sum: [1, 0], count: 1 }]);
  assert.deepEqual(entry.learned, { voiceId: "new", print: [1, 0] });
  assert.equal(entry.auto, false);
});
test("renaming to the same voice counts once", () => {
  const first = nameSpeaker({ print: [1, 0] }, "Sari", [], id);
  const again = nameSpeaker(first.entry, "Sari", first.changed, id);
  assert.equal(again.changed.length, 1);
  assert.equal(again.changed[0].count, 1);
  assert.deepEqual(again.changed[0].sum, [1, 0]);
});
test("renaming moves the print to the new voice", () => {
  const first = nameSpeaker({ print: [1, 0] }, "Sari", [B], id);
  const voices = [B, ...first.changed];
  const { entry, changed } = nameSpeaker(first.entry, "Budi", voices, id);
  const sari = changed.find((v) => v.name === "Sari");
  const budi = changed.find((v) => v.name === "Budi");
  assert.equal(sari.count, 0);
  assert.deepEqual(sari.sum, [0, 0]);
  assert.equal(budi.count, 2);
  assert.deepEqual(budi.sum, [1, 1]);
  assert.deepEqual(entry.learned, { voiceId: "B", print: [1, 0] });
});
test("clearing withdraws the print and blocks auto", () => {
  const first = nameSpeaker({ print: [1, 0], seconds: 4 }, "Sari", [], id);
  const { entry, changed } = nameSpeaker(first.entry, "  ", first.changed, id);
  assert.deepEqual(entry, { print: [1, 0], seconds: 4, noAuto: true });
  assert.equal(changed[0].count, 0);
});
test("learned voice missing does not crash or resurrect it", () => {
  const entry = { name: "Gone", voiceId: "gone", auto: false, print: [1, 0], learned: { voiceId: "gone", print: [1, 0] } };
  const res = nameSpeaker(entry, "Budi", [B], id);
  assert.deepEqual(res.changed.map((v) => v.id), ["B"]);
  const cleared = nameSpeaker(entry, "", [B], id);
  assert.deepEqual(cleared.changed, []);
});
test("naming without a print renames only", () => {
  assert.deepEqual(nameSpeaker({}, "Old", [], id), { entry: { name: "Old", auto: false }, changed: [] });
  assert.deepEqual(nameSpeaker(undefined, "Old", [], id).changed, []);
});
test("naming clears noAuto", () => {
  assert.equal(nameSpeaker({ print: [1, 0], noAuto: true }, "Sari", [], id).entry.noAuto, undefined);
});
test("updateSpeaker auto-names after enough speech", () => {
  assert.equal(updateSpeaker({}, { print: [1, 0], seconds: 2 }, [A]).name, undefined);
  assert.deepEqual(updateSpeaker(undefined, { print: [1, 0], seconds: 3 }, [A]), {
    print: [1, 0], seconds: 3, name: "Ana", voiceId: "A", auto: true,
  });
});
test("updateSpeaker never auto-names with noAuto or over an existing name", () => {
  assert.equal(updateSpeaker({ noAuto: true }, { print: [1, 0], seconds: 5 }, [A]).name, undefined);
  const named = updateSpeaker({ name: "X", auto: false }, { print: [0.9, 0.1], seconds: 5 }, [A]);
  assert.equal(named.name, "X");
  assert.deepEqual(named.print, [0.9, 0.1]);
});
test("a voice emptied by renames never matches despite float leftovers", () => {
  const ghost = { id: "G", name: "Ghost", sum: [7e-17, 2e-17], count: 0 };
  assert.equal(matchVoice([1, 0], [ghost], 0.5), null);
});
