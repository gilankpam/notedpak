import { useState, useEffect, useRef, useCallback } from "react";
import { listMeetings, putMeeting, deleteMeeting } from "@/lib/db.js";
import { recoverInterrupted } from "@/lib/meeting.js";

const SAVE_ERROR = "Couldn't save to this browser's storage. Copy anything you need before closing the tab.";
const sorted = (map) => [...map.values()].sort((a, b) => b.startedAt - a.startedAt);

export function useMeetings() {
  const byId = useRef(new Map()); // latest state, so update() never sees stale closures
  const timers = useRef(new Map());
  const [meetings, setMeetings] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const publish = () => setMeetings(sorted(byId.current));
  const track = (p) => p.then(() => setSaveError(null), () => setSaveError(SAVE_ERROR));

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const list = await listMeetings();
        const held = ((await navigator.locks?.query())?.held ?? []).map((l) => l.name);
        const changed = recoverInterrupted(list, held);
        for (const m of [...list, ...changed]) byId.current.set(m.id, m);
        changed.forEach((m) => track(putMeeting(m)));
      } catch {
        setSaveError(SAVE_ERROR);
      }
      if (live) { publish(); setLoaded(true); }
    })();
    return () => { live = false; };
  }, []);

  const get = useCallback((id) => byId.current.get(id), []);

  const create = useCallback((m) => {
    byId.current.set(m.id, m);
    publish();
    return track(putMeeting(m));
  }, []);

  const update = useCallback((id, fn, { debounceMs = 0 } = {}) => {
    const cur = byId.current.get(id);
    if (!cur) return;
    byId.current.set(id, fn(cur));
    publish();
    clearTimeout(timers.current.get(id));
    const write = () => { timers.current.delete(id); const m = byId.current.get(id); if (m) track(putMeeting(m)); };
    if (debounceMs) timers.current.set(id, setTimeout(write, debounceMs));
    else write();
  }, []);

  const remove = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    byId.current.delete(id);
    publish();
    return track(deleteMeeting(id));
  }, []);

  return { meetings, loaded, saveError, get, create, update, remove };
}
