export const newMeeting = ({ id, title, now }) => ({
  id, title, startedAt: now, endedAt: null, durationMs: 0, status: "recording", lines: [], notes: null,
});

export const appendLine = (m, { t, speaker, text }) => ({
  ...m,
  lines: [...m.lines, { id: `l${m.lines.length}`, t, speaker, text }],
  durationMs: Math.max(m.durationMs, t),
});

export const editLine = (m, lineId, text) => ({
  ...m,
  lines: m.lines.map((l) => (l.id === lineId ? { ...l, text } : l)),
});

export const lockName = (id) => "notedpak-recording-" + id;

export const recoverInterrupted = (meetings, heldLockNames) =>
  meetings
    .filter((m) => m.status === "recording" && !heldLockNames.includes(lockName(m.id)))
    .map((m) => ({ ...m, status: "interrupted", endedAt: m.startedAt + m.durationMs }));

export const speakerLabel = (s, speakers) =>
  speakers?.[s]?.name ?? (s === "you" ? "You" : "Speaker " + (s + 1));

export const setSpeaker = (m, index, entry) => ({ ...m, speakers: { ...m.speakers, [index]: entry } });

const SPEAKER_COLORS = ["text-speaker-1", "text-speaker-2", "text-speaker-3", "text-speaker-4", "text-speaker-5"];
export const speakerColor = (s) => (s === "you" ? "text-foreground" : SPEAKER_COLORS[s % SPEAKER_COLORS.length]);

export const speakerCount = (lines) => new Set(lines.map((l) => l.speaker).filter((s) => s != null)).size;

export const transcriptText = (lines, withSpeakers, speakers) =>
  lines.map((l) => (withSpeakers && l.speaker != null ? `${speakerLabel(l.speaker, speakers)}: ${l.text}` : l.text)).join("\n");

export function formatClock(ms) {
  const s = Math.floor(ms / 1000);
  const p = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const mm = p(Math.floor(s / 60) % 60), ss = p(s % 60);
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const dayStart = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

export function railLabel(m, now, locale) {
  if (m.status === "recording") return "Recording now";
  const mins = Math.round(m.durationMs / 60000);
  const dur = mins === 0 ? "<1 min" : `${mins} min`;
  const days = Math.round((dayStart(now) - dayStart(m.startedAt)) / 864e5);
  const fmt = (o) => new Intl.DateTimeFormat(locale, o).format(m.startedAt);
  const when = days <= 0 ? "Today" : days === 1 ? "Yesterday"
    : days <= 6 ? fmt({ weekday: "short" }) : fmt({ month: "short", day: "numeric" });
  return `${when} · ${dur}`;
}

export function reviewSubtitle(m, locale) {
  const end = m.endedAt ?? m.startedAt + m.durationMs;
  const date = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(m.startedAt);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const n = speakerCount(m.lines);
  return [date, `${time.format(m.startedAt)} – ${time.format(end)}`, n > 0 && `${n} speaker${n === 1 ? "" : "s"}`]
    .filter(Boolean).join(" · ");
}

const TASK = /^(\s*[-*+]\s+\[)([ xX])(\])/gm;

export function toggleTask(markdown, n) {
  let i = -1;
  return markdown.replace(TASK, (all, a, mark, b) =>
    ++i === n ? a + (mark === " " ? "x" : " ") + b : all);
}

// The task item whose bullet starts at `offset`: its toggleTask index (-1 for "1. [ ]" or quoted items) and tick
export const taskAt = (markdown, offset) => ({
  index: [...markdown.matchAll(TASK)].findIndex((m) => m.index + m[1].search(/\S/) === offset),
  checked: /^\S+\s+\[[xX]\]/.test(markdown.slice(offset)),
});

export function highlightParts(text, query) {
  if (!query) return [{ text, match: false }];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), match: false });
    parts.push({ text: m[0], match: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}

export function createSegmentAssembler() {
  const queue = [];
  return {
    sent: (t) => { queue.push({ t, clip: t, text: "" }); },
    chunk(text) {
      if (queue.length) queue[0].text += text;
    },
    // nextMs: the clip goes on with another speaker's part, starting nextMs after the clip's start
    end(speaker, nextMs = null) {
      const s = queue.shift();
      if (s && typeof nextMs === "number") queue.unshift({ t: s.clip + nextMs, clip: s.clip, text: "" });
      const text = s?.text.trim();
      return text ? { t: s.t, speaker, text } : null;
    },
    pending: () => queue[0]?.text ?? "",
  };
}
