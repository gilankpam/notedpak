// pyannote segmentation-3.0 ids: 0 = no speech, 1–3 = one local speaker, 4–6 = two speakers overlapping.
export const MIN_PART_SEC = 0.5; // shorter speaker runs are blips, not turns: they join a neighbour

export function mergeAdjacent(parts) {
  const out = [];
  for (const p of parts) {
    if (out.length && out.at(-1).speaker === p.speaker) out.at(-1).end = p.end;
    else out.push({ ...p });
  }
  return out;
}

// Contiguous [{ start, end, speaker }] (seconds) covering 0..totalSec, cut midway between speakers' runs.
export function speakerParts(segments, totalSec, minSec = MIN_PART_SEC) {
  let runs = mergeAdjacent(segments.filter((s) => s.id >= 1 && s.id <= 3).map(({ id, start, end }) => ({ start, end, speaker: id })));
  if (!runs.length) return [{ start: 0, end: totalSec, speaker: 0 }];
  while (runs.length > 1) {
    let i = 0;
    runs.forEach((r, j) => { if (r.end - r.start < runs[i].end - runs[i].start) i = j; });
    if (runs[i].end - runs[i].start >= minSec) break;
    const len = (r) => (r ? r.end - r.start : -1);
    runs[i].speaker = (len(runs[i - 1]) >= len(runs[i + 1]) ? runs[i - 1] : runs[i + 1]).speaker;
    runs = mergeAdjacent(runs);
  }
  return runs.map((r, i) => ({
    start: i === 0 ? 0 : (runs[i - 1].end + r.start) / 2,
    end: i === runs.length - 1 ? totalSec : (r.end + runs[i + 1].start) / 2,
    speaker: r.speaker,
  }));
}
