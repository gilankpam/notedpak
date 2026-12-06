// Saved voices: { id, name, sum, count }. A voice is the sum of the prints of every speaker the user named with it.
import { dot } from "./speakers.js";

export const VOICE_THRESHOLD = 0.5;
export const MIN_MATCH_SECONDS = 3;

const key = (name) => name.trim().toLowerCase();
export const findVoiceByName = (voices, name) => voices.find((v) => key(v.name) === key(name));

// print is unit length, so cosine only needs the sum's norm
export function matchVoice(print, voices, threshold) {
  let best = null, bestSim = -Infinity;
  for (const v of voices) {
    const n = Math.sqrt(dot(v.sum, v.sum));
    if (!n || !v.count) continue; // a voice emptied by renames keeps float leftovers
    const sim = dot(print, v.sum) / n;
    if (sim > bestSim) { best = v; bestSim = sim; }
  }
  return best && bestSim >= threshold ? best : null;
}

export function updateSpeaker(entry = {}, { print, seconds }, voices) {
  const next = { ...entry, print, seconds };
  if (next.name || next.noAuto || seconds < MIN_MATCH_SECONDS) return next;
  const v = matchVoice(print, voices, VOICE_THRESHOLD);
  return v ? { ...next, name: v.name, voiceId: v.id, auto: true } : next;
}

const shift = (v, print, sign) => ({ ...v, sum: v.sum.map((x, i) => x + sign * print[i]), count: v.count + sign });

export function nameSpeaker(entry = {}, name, voices, newId) {
  const { name: _n, voiceId: _v, auto: _a, noAuto: _x, learned, ...rest } = entry;
  const changed = new Map();
  const current = (id) => changed.get(id) ?? voices.find((v) => v.id === id);

  const old = learned && current(learned.voiceId);
  if (old) changed.set(old.id, shift(old, learned.print, -1));

  const trimmed = name.trim();
  if (!trimmed) return { entry: { ...rest, noAuto: true }, changed: [...changed.values()] };

  let v = findVoiceByName(voices.map((x) => current(x.id)), trimmed);
  if (!v && !rest.print) return { entry: { ...rest, name: trimmed, auto: false }, changed: [...changed.values()] };
  v ??= { id: newId(), name: trimmed, sum: rest.print.map(() => 0), count: 0 };
  const next = { ...rest, name: v.name, voiceId: v.id, auto: false };
  if (rest.print) {
    changed.set(v.id, shift(v, rest.print, 1));
    next.learned = { voiceId: v.id, print: rest.print };
  }
  return { entry: next, changed: [...changed.values()] };
}
