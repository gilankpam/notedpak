import { useState, useEffect, useRef, useCallback } from "react";
import { listMeetings, putMeeting, deleteMeeting } from "@/lib/db.js";
import { recoverInterrupted, lockName } from "@/lib/meeting.js";

const SAVE_ERROR = "Couldn't save to this browser's storage. Copy anything you need before closing the tab.";
const STASH = "notedpak-pending";
const readStash = () => { try { return JSON.parse(localStorage.getItem(STASH)) ?? {}; } catch { return {}; } };
const writeStash = (o) => { try { localStorage.setItem(STASH, JSON.stringify(o)); } catch { /* storage unavailable */ } };
const stamp = (m, prev = m) => ({ ...m, updatedAt: Math.max(Date.now(), (prev.updatedAt ?? 0) + 1) }); // strictly increasing per meeting
const sorted = (map) => [...map.values()].sort((a, b) => b.startedAt - a.startedAt);

export function useMeetings() {
  const byId = useRef(new Map()); // latest state, so update() never sees stale closures
  const timers = useRef(new Map());
  const [meetings, setMeetings] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const flush = (id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const m = byId.current.get(id);
    if (m) track(putMeeting(m));
  };
  const flushAll = () => [...timers.current.keys()].forEach(flush);

  // IndexedDB writes started during unload can be aborted (seen in Chrome), so also stash synchronously
  const onPageHide = () => {
    const stash = readStash(); // shared by all tabs: merge by id, newest wins
    for (const id of timers.current.keys()) {
      const m = byId.current.get(id);
      if (m && (stash[id]?.updatedAt ?? 0) < m.updatedAt) stash[id] = m;
    }
    writeStash(stash);
    flushAll();
  };

  const publish = () => setMeetings(sorted(byId.current));
  const track = (p) => p.then(() => setSaveError(null), () => setSaveError(SAVE_ERROR));

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const list = await listMeetings();
        const held = ((await navigator.locks?.query().catch(() => null))?.held ?? []).map((l) => l.name);
        const drop = (id) => { const st = readStash(); delete st[id]; writeStash(st); };
        for (const m of Object.values(readStash())) {
          const i = list.findIndex((x) => x.id === m.id);
          if (i >= 0 && (list[i].updatedAt ?? 0) >= m.updatedAt || held.includes(lockName(m.id))) { drop(m.id); continue; }
          i < 0 ? list.push(m) : (list[i] = m);
          putMeeting(m).then(() => drop(m.id)).catch(() => setSaveError(SAVE_ERROR)); // stays stashed until the write lands
        }
        const changed = recoverInterrupted(list, held).map((m) => stamp(m));
        for (const m of [...list, ...changed]) byId.current.set(m.id, m);
        changed.forEach((m) => track(putMeeting(m)));
      } catch {
        setSaveError(SAVE_ERROR);
      }
      if (live) { publish(); setLoaded(true); }
    })();
    const onHide = () => document.visibilityState === "hidden" && flushAll();
    addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      live = false;
      removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onHide);
      flushAll();
    };
  }, []);

  const get = useCallback((id) => byId.current.get(id), []);

  const create = useCallback((m) => {
    const next = stamp(m);
    byId.current.set(m.id, next);
    publish();
    return track(putMeeting(next));
  }, []);

  const update = useCallback((id, fn, { debounceMs = 0 } = {}) => {
    const cur = byId.current.get(id);
    if (!cur) return;
    byId.current.set(id, stamp(fn(cur), cur));
    publish();
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (debounceMs) timers.current.set(id, setTimeout(() => flush(id), debounceMs));
    else flush(id);
  }, []);

  const remove = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    byId.current.delete(id);
    publish();
    const st = readStash(); // or the next load restores it from a stale stash
    delete st[id];
    writeStash(st);
    return track(deleteMeeting(id));
  }, []);

  return { meetings, loaded, saveError, get, create, update, remove };
}
