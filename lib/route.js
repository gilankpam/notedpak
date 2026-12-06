export function parseHash(hash) {
  const m = /^#\/m\/(.+)$/.exec(hash || "");
  if (m) {
    try { return { view: "meeting", id: decodeURIComponent(m[1]) }; } catch { return { view: "ready" }; }
  }
  return hash === "#/settings" ? { view: "settings" } : { view: "ready" };
}

export const meetingHash = (id) => "#/m/" + encodeURIComponent(id);
