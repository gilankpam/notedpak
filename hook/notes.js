import { useState, useRef, useCallback } from "react";
import { loadSettings, notesModelLabel } from "@/lib/settings.js";
import { transcriptText } from "@/lib/meeting.js";
import { cleanTitle } from "@/lib/notes-models.js";

const SAVE_EVERY_MS = 2000;

// The worker is made on first use and terminated on cancel: the worker cannot abort an API stream,
// and a fresh worker means no late messages from the cancelled run reach the next one.
export function useNotes(meetings) {
  const meetingsRef = useRef(meetings);
  meetingsRef.current = meetings;
  const worker = useRef(null);
  const job = useRef(null); // { meetingId, local, savedAt }
  const [writing, setWriting] = useState(null);
  const [error, setError] = useState(null);

  const setNotes = (id, patch, opts) =>
    meetingsRef.current.update(id, (m) => ({ ...m, notes: { ...m.notes, ...patch(m.notes) } }), opts);

  const finish = (patch) => {
    const j = job.current;
    job.current = null;
    setWriting(null);
    if (j?.local) {
      // free the GPU for the next recording; the next run reloads from the browser cache
      worker.current?.terminate();
      worker.current = null;
    }
    if (j) setNotes(j.meetingId, () => patch); // immediate write
    return j;
  };

  const cancel = useCallback(() => {
    if (!job.current) return;
    worker.current?.terminate();
    worker.current = null;
    finish({ complete: false });
  }, []);

  const onMessage = (e) => {
    const j = job.current;
    if (!j) return;
    const { status, state, output, data } = e.data;
    if (status === "summarizing_started") setWriting({ meetingId: j.meetingId, phase: "thinking" });
    else if (status === "update") {
      setWriting({ meetingId: j.meetingId, phase: state === "answering" ? "writing" : "thinking" });
      if (!output) return;
      // debounce alone would never fire during a steady stream, so save at least every SAVE_EVERY_MS
      const due = Date.now() - j.savedAt >= SAVE_EVERY_MS;
      if (due) j.savedAt = Date.now();
      setNotes(j.meetingId, (n) => ({ markdown: n.markdown + output }), { debounceMs: due ? 0 : SAVE_EVERY_MS });
    } else if (status === "title") {
      const title = cleanTitle(output ?? "");
      // read the title at write time: a name typed while the notes were written wins
      if (title) meetingsRef.current.update(j.meetingId, (m) => (m.title?.trim() ? m : { ...m, title }));
    } else if (status === "summarizing_complete") finish({ complete: true });
    else if (status === "error") {
      const { meetingId } = finish({ complete: false });
      setError({ meetingId, message: String(data) });
    }
  };

  const write = useCallback((meeting) => {
    cancel();
    const settings = loadSettings();
    if (!worker.current) {
      worker.current = new Worker(new URL("../worker/summarization.js", import.meta.url), { type: "module" });
      worker.current.onerror = (e) => onMessage({ data: { status: "error", data: e.message || "Notes worker failed" } });
    }
    worker.current.onmessage = onMessage;
    job.current = { meetingId: meeting.id, local: settings.llm.type === "local", savedAt: Date.now() };
    setError(null);
    setWriting({ meetingId: meeting.id, phase: "loading" });
    setNotes(meeting.id, () => ({
      markdown: "", model: notesModelLabel(settings), writtenAt: Date.now(), edited: false, complete: false,
    }));
    worker.current.postMessage({
      type: "summarize",
      data: {
        transcriptionText: transcriptText(meeting.lines, settings.stt.enableDiarization, meeting.speakers),
        meetingTitle: meeting.title,
        wantTitle: !meeting.title?.trim(),
        settings,
      },
    });
  }, []);

  return { writing, error, write, cancel, busyLocal: !!writing && job.current?.local === true };
}
