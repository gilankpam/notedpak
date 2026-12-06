import test from "node:test";
import assert from "node:assert/strict";
import {
  newMeeting, appendLine, editLine, lockName, recoverInterrupted, transcriptText, speakerLabel, speakerColor, speakerCount,
  formatClock, railLabel, reviewSubtitle, toggleTask, taskAt, highlightParts, createSegmentAssembler, setSpeaker,
} from "./meeting.js";

const at = (...a) => new Date(...a).getTime();
const MIN = 60e3;
const meet = (o) => ({ ...newMeeting({ id: "x", title: "T", now: at(2026, 11, 6, 10, 2) }), ...o });

test("newMeeting starts recording and empty", () => {
  const m = newMeeting({ id: "a", title: "T", now: 5 });
  assert.deepEqual(m, { id: "a", title: "T", startedAt: 5, endedAt: null, durationMs: 0, status: "recording", lines: [], notes: null });
});
test("appendLine assigns ids and raises durationMs to the largest t", () => {
  let m = newMeeting({ id: "a", title: "T", now: 0 });
  m = appendLine(m, { t: 4000, speaker: 0, text: "one" });
  m = appendLine(m, { t: 2000, speaker: null, text: "two" });
  assert.deepEqual(m.lines.map((l) => l.id), ["l0", "l1"]);
  assert.equal(m.durationMs, 4000);
});
test("editLine changes only that line's text", () => {
  let m = appendLine(newMeeting({ id: "a", title: "T", now: 0 }), { t: 1, speaker: 0, text: "x" });
  m = appendLine(m, { t: 2, speaker: 0, text: "y" });
  const e = editLine(m, "l1", "z");
  assert.deepEqual(e.lines.map((l) => l.text), ["x", "z"]);
  assert.equal(m.lines[1].text, "y");
});
test("recoverInterrupted returns only unlocked recording meetings", () => {
  const a = meet({ id: "a", startedAt: 1000, durationMs: 500 });
  const b = meet({ id: "b" });
  const c = meet({ id: "c", status: "stopped" });
  const out = recoverInterrupted([a, b, c], [lockName("b")]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "a");
  assert.equal(out[0].status, "interrupted");
  assert.equal(out[0].endedAt, 1500);
});
test("transcriptText with and without speakers", () => {
  const lines = [{ id: "l0", t: 0, speaker: 0, text: "Hi" }, { id: "l1", t: 1, speaker: null, text: "Yo" }];
  assert.equal(transcriptText(lines, true), "Speaker 1: Hi\nYo");
  assert.equal(transcriptText(lines, false), "Hi\nYo");
});
test("speaker label and count", () => {
  assert.equal(speakerLabel(1), "Speaker 2");
  assert.equal(speakerCount([{ speaker: 0 }, { speaker: 0 }, { speaker: 2 }, { speaker: null }]), 2);
});
test("formatClock", () => {
  assert.equal(formatClock(5000), "00:05");
  assert.equal(formatClock(14 * MIN + 32e3), "14:32");
  assert.equal(formatClock(3723000), "1:02:03");
});
test("railLabel", () => {
  const now = at(2026, 11, 6, 12, 0);
  const L = (start, durationMs, extra) => railLabel(meet({ startedAt: start, durationMs, status: "stopped", ...extra }), now, "en-US");
  assert.equal(L(at(2026, 11, 6, 10, 0), 32 * MIN), "Today · 32 min");
  assert.equal(L(at(2026, 11, 5, 23, 0), 5 * MIN), "Yesterday · 5 min");
  assert.equal(L(at(2026, 11, 3, 9, 0), 48 * MIN), "Thu · 48 min");
  assert.equal(L(at(2026, 10, 26, 9, 0), 21 * MIN), "Nov 26 · 21 min");
  assert.equal(L(at(2026, 11, 6, 10, 0), 20e3), "Today · <1 min");
  assert.equal(L(at(2026, 11, 6, 10, 0), 20e3, { status: "recording" }), "Recording now");
});
test("reviewSubtitle", () => {
  const m = meet({ startedAt: at(2026, 11, 6, 10, 2), endedAt: at(2026, 11, 6, 10, 34), status: "stopped",
    lines: [{ id: "l0", t: 0, speaker: 0, text: "a" }, { id: "l1", t: 1, speaker: 1, text: "b" }] });
  assert.equal(reviewSubtitle(m, "en-US"), "Sun, Dec 6 · 10:02 – 10:34 · 2 speakers");
  assert.equal(reviewSubtitle({ ...m, lines: [] }, "en-US"), "Sun, Dec 6 · 10:02 – 10:34");
  assert.match(reviewSubtitle({ ...m, lines: [m.lines[0]] }, "en-US"), /1 speaker$/);
});
test("toggleTask", () => {
  const md = "- [ ] a\n* [x] b\n- c";
  assert.equal(toggleTask(md, 1), "- [ ] a\n* [ ] b\n- c");
  assert.equal(toggleTask(md, 0), "- [x] a\n* [x] b\n- c");
  assert.equal(toggleTask(md, 5), md);
});
test("taskAt", () => {
  const md = "- [ ] a\n1. [X] o\n  * [x] b\n> - [ ] q\n- [ ] c";
  assert.deepEqual(taskAt(md, 0), { index: 0, checked: false });
  assert.deepEqual(taskAt(md, md.indexOf("* [x]")), { index: 1, checked: true });
  assert.deepEqual(taskAt(md, md.indexOf("1.")), { index: -1, checked: true });
  assert.deepEqual(taskAt(md, md.indexOf("- [ ] q")), { index: -1, checked: false });
  assert.deepEqual(taskAt(md, md.lastIndexOf("- [ ] c")), { index: 2, checked: false });
  const loose = "- [x] a\n\n- [ ] b";
  assert.deepEqual(taskAt(loose, 0), { index: 0, checked: true });
  assert.deepEqual(taskAt(loose, loose.indexOf("- [ ] b")), { index: 1, checked: false });
});
test("highlightParts", () => {
  assert.deepEqual(highlightParts("Flag the flag", "flag"), [
    { text: "Flag", match: true }, { text: " the ", match: false }, { text: "flag", match: true }]);
  assert.deepEqual(highlightParts("x", ""), [{ text: "x", match: false }]);
  assert.deepEqual(highlightParts("axb a.b", "a.b"), [{ text: "axb ", match: false }, { text: "a.b", match: true }]);
});
test("segment assembler", () => {
  const s = createSegmentAssembler();
  s.sent(1000); s.sent(5000);
  s.chunk(" Hi");
  assert.equal(s.pending(), " Hi");
  s.chunk(" there");
  assert.deepEqual(s.end(0), { t: 1000, speaker: 0, text: "Hi there" });
  s.chunk(" ");
  assert.equal(s.end(null), null);
  assert.equal(s.end(null), null);
  s.sent(2000); s.chunk(" Yo");
  assert.deepEqual(s.end("you"), { t: 2000, speaker: "you", text: "Yo" });
});
test("assembler splits one clip into several lines", () => {
  const s = createSegmentAssembler();
  s.sent(1000); s.sent(9000);
  s.chunk(" Hi");
  assert.deepEqual(s.end(0, 2500), { t: 1000, speaker: 0, text: "Hi" });
  assert.equal(s.pending(), "");
  s.chunk(" Yo");
  assert.deepEqual(s.end(1), { t: 3500, speaker: 1, text: "Yo" });
  s.chunk(" Next");
  assert.deepEqual(s.end(0), { t: 9000, speaker: 0, text: "Next" });
});
test("an empty part still advances the clip's time", () => {
  const s = createSegmentAssembler();
  s.sent(0);
  assert.equal(s.end(0, 1000), null);
  s.chunk(" B");
  assert.deepEqual(s.end(1), { t: 1000, speaker: 1, text: "B" });
});
test("You and numbered speakers", () => {
  assert.equal(speakerLabel("you"), "You");
  assert.equal(speakerLabel(0), "Speaker 1");
  assert.equal(speakerColor(0), "text-speaker-1");
  assert.equal(speakerColor(6), "text-speaker-2");
  assert.ok(!["text-speaker-1", "text-speaker-2", "text-speaker-3", "text-speaker-4", "text-speaker-5"].includes(speakerColor("you")));
  assert.equal(transcriptText([{ speaker: "you", text: "Hi" }, { speaker: 1, text: "Yo" }], true), "You: Hi\nSpeaker 2: Yo");
  assert.equal(speakerCount([{ speaker: "you" }, { speaker: 0 }, { speaker: null }]), 2);
});
test("speakerLabel uses a name when the meeting has one (index 0 name)", () => {
  const sp = { 0: { name: "Budi" }, 2: { print: [1] } };
  assert.equal(speakerLabel(0, sp), "Budi");
  assert.equal(speakerLabel(2, sp), "Speaker 3");
  assert.equal(speakerLabel("you", sp), "You");
  assert.equal(speakerLabel(1, undefined), "Speaker 2");
});
test("transcriptText names speakers", () => {
  const lines = [{ speaker: 0, text: "Hi" }, { speaker: 1, text: "Yo" }];
  assert.equal(transcriptText(lines, true, { 0: { name: "Budi", auto: true } }), "Budi: Hi\nSpeaker 2: Yo");
});
test("setSpeaker replaces one entry and keeps the rest", () => {
  const m = setSpeaker(meet({ speakers: { 1: { name: "A" } } }), 0, { name: "B" });
  assert.deepEqual(m.speakers, { 0: { name: "B" }, 1: { name: "A" } });
});
