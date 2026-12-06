import { useState, useEffect, useRef, useCallback } from "react";
import { listVoices, putVoices, deleteVoice } from "@/lib/db.js";
import { setSpeaker } from "@/lib/meeting.js";
import { nameSpeaker } from "@/lib/voices.js";

// shortcut: two open tabs editing voices — last write wins; fine until voices sync
export function useVoices(meetings) {
  const meetingsRef = useRef(meetings);
  meetingsRef.current = meetings;
  const list = useRef([]); // latest state, so callbacks never see a stale list
  const [voices, setVoices] = useState([]);
  const publish = (next) => setVoices((list.current = next));

  useEffect(() => {
    listVoices().then((v) => publish([...v, ...list.current.filter((x) => !v.some((y) => y.id === x.id))]), (e) => console.error("Couldn't load saved voices", e));
  }, []);

  const get = useCallback(() => list.current, []);

  const name = useCallback((meetingId, index, typed) => {
    const m = meetingsRef.current.get(meetingId);
    if (!m) return;
    const { entry, changed } = nameSpeaker(m.speakers?.[index], typed, list.current, () => crypto.randomUUID());
    meetingsRef.current.update(meetingId, (cur) => setSpeaker(cur, index, entry));
    if (!changed.length) return;
    publish([...list.current.filter((v) => !changed.some((c) => c.id === v.id)), ...changed]);
    putVoices(changed).catch((e) => console.error("Couldn't save voices", e));
  }, []);

  // swap a live-named speaker's partial print for its final one
  const refresh = useCallback((meetingId) => {
    const speakers = meetingsRef.current.get(meetingId)?.speakers ?? {};
    for (const [index, s] of Object.entries(speakers)) {
      if (s.learned && s.print !== s.learned.print && list.current.some((v) => v.id === s.learned.voiceId)) {
        name(meetingId, index, s.name);
      }
    }
  }, []);

  const remove = useCallback((id) => {
    publish(list.current.filter((v) => v.id !== id));
    deleteVoice(id).catch((e) => console.error("Couldn't delete voice", e));
  }, []);

  return { voices, get, name, refresh, remove };
}
