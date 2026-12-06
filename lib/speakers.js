// Each speaker is the running sum of its L2-normalised embeddings; matching is cosine against that sum.
const unit = (v) => {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return Array.from(v, (x) => x / n);
};
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

export function createSpeakerGrouper({ threshold, minNewSpeakerSeconds = 1 }) {
  const sums = [];
  return {
    assign(embedding, seconds) {
      const u = unit(embedding);
      let best = -1, bestSim = -Infinity;
      sums.forEach((s, i) => {
        const sim = dot(u, s) / (Math.sqrt(dot(s, s)) || 1);
        if (sim > bestSim) { best = i; bestSim = sim; }
      });
      if (best >= 0 && bestSim >= threshold) { sums[best] = sums[best].map((x, i) => x + u[i]); return best; }
      // Short clips may join an existing speaker but never start a new one, and never move its average.
      if (best < 0 || seconds >= minNewSpeakerSeconds) { sums.push(u); return sums.length - 1; }
      return best;
    },
  };
}
