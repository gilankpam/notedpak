import { useState, useRef, useCallback } from "react";
import { AudioService } from "@/service/audio-service.js";
import { TranscriptionService } from "@/service/transcription.js";
import { loadSettings } from "@/lib/settings.js";
import { getAsrModel } from "@/lib/asr-models.js";
import { newMeeting, appendLine, lockName, createSegmentAssembler, setSpeaker } from "@/lib/meeting.js";
import { updateSpeaker } from "@/lib/voices.js";

const modelInfo = (stt) => {
  const { label, size } = getAsrModel(stt.model);
  return { label, size };
};
const elapsed = (r) => r.base + (r.since == null ? 0 : Date.now() - r.since);

// Lives at the app root for the page's lifetime, so there is no unmount cleanup:
// a StrictMode cleanup would cancel the Ready screen's preload.
export function useRecorder(meetings, voices) {
  const [svc] = useState(() => new TranscriptionService());
  const [audio] = useState(() => new AudioService());
  const meetingsRef = useRef(meetings);
  meetingsRef.current = meetings;
  const voicesRef = useRef(voices);
  voicesRef.current = voices;

  const modelRef = useRef(null);
  const [model, setModel] = useState(() => {
    modelRef.current = { state: "idle", percent: null, error: null, key: null, ...modelInfo(loadSettings().stt) };
    return modelRef.current;
  });
  const setM = (patch) => setModel((modelRef.current = { ...modelRef.current, ...patch }));

  // the live recording: { id, stt, diarize, assembler, base, since, paused, muted, finishing, unlock }
  const rec = useRef(null);
  const starting = useRef(false);
  const [live, setLive] = useState(null);
  const show = (r) => setLive({
    meetingId: r.id, paused: r.paused, muted: r.muted, micOnly: audio.micOnly,
    finishing: r.finishing, diarize: r.diarize, pendingText: r.assembler.pending(),
  });

  const load = (stt) => {
    const key = `${stt.model}|${stt.enableDiarization}`;
    if (modelRef.current.key !== key || !["loading", "ready"].includes(modelRef.current.state)) {
      const files = {};
      setM({ state: "loading", percent: null, error: null, key, ...modelInfo(stt) });
      svc.load(stt.model, stt.enableDiarization, (e) => {
        if (e.status !== "progress" || !e.total) return;
        files[e.file] = e;
        const all = Object.values(files);
        const total = all.reduce((s, f) => s + f.total, 0);
        setM({ percent: Math.round((100 * all.reduce((s, f) => s + f.loaded, 0)) / total) });
      }).then(
        () => modelRef.current.key === key && setM({ state: "ready", percent: 100 }),
        (err) => {
          // "Load cancelled" means a newer load or a dispose superseded this one
          if (modelRef.current.key === key && err.message !== "Load cancelled") setM({ state: "error", error: err.message });
        },
      );
    }
  };

  const preload = useCallback(() => {
    if (!rec.current && !starting.current) load(loadSettings().stt);
  }, []);

  const elapsedMs = useCallback(() => (rec.current ? elapsed(rec.current) : 0), []);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r || r.finishing) return;
    r.finishing = true;
    await audio.pauseVAD()?.catch(() => {}); // sends the sentence in progress before the drain
    audio.stopAllStreams();
    r.base = elapsed(r);
    r.since = null;
    show(r);
    await svc.drain(); // the last queued segments still reach the meeting
    meetingsRef.current.update(r.id, (m) => ({ ...m, status: "stopped", endedAt: Date.now(), durationMs: r.base }));
    voicesRef.current.refresh(r.id);
    r.unlock();
    svc.onSegment = null;
    svc.dispose();
    setM({ state: "idle", percent: null, key: null });
    rec.current = null;
    setLive(null);
  }, []);

  const start = useCallback(async (title) => {
    if (rec.current || starting.current) return { error: "Already recording" };
    starting.current = true;
    const settings = loadSettings();
    const r = { stt: settings.stt, diarize: settings.stt.enableDiarization, id: null, assembler: createSegmentAssembler(), base: 0, since: null, paused: false, muted: false, finishing: false };
    try {
      load(settings.stt); // joins a running preload; must be called before setupVAD so send() has a worker
      svc.onSegment = (u) => {
        if (rec.current !== r) return;
        if (u.type === "error") return setM({ error: u.message });
        if (u.type === "end") {
          const line = r.assembler.end(u.speaker, u.next);
          const heard = typeof u.speaker === "number" && u.voice;
          if (line || heard) {
            meetingsRef.current.update(r.id, (m) => {
              if (heard) m = setSpeaker(m, u.speaker, updateSpeaker(m.speakers?.[u.speaker], u.voice, voicesRef.current.get()));
              return line ? appendLine(m, line) : m;
            });
          }
        } else r.assembler.chunk(u.text);
        show(r);
      };
      const res = await audio.setupVAD((pcm, from) => {
        if (rec.current !== r) return;
        r.assembler.sent(Math.max(0, elapsed(r) - pcm.length / 16));
        svc.send(pcm, from === "mic" && !audio.micOnly ? "you" : "other", r.stt.language);
      });
      if (res !== "ok") return { error: res };

      const now = Date.now();
      r.id = crypto.randomUUID();
      r.since = now;
      rec.current = r;
      meetingsRef.current.create(newMeeting({ id: r.id, title, now }));
      const held = new Promise((resolve) => (r.unlock = resolve));
      navigator.locks?.request(lockName(r.id), () => held);
      audio.toggleMic(true);
      audio.onCaptureEnded = stop;
      show(r);
      audio.resumeVAD();
      return { id: r.id };
    } catch (err) {
      audio.stopAllStreams();
      return { error: err.message || String(err) };
    } finally {
      starting.current = false;
    }
  }, []);

  const pause = useCallback(() => {
    const r = rec.current;
    if (!r || r.paused || r.finishing) return;
    audio.pauseVAD()?.catch(() => {});
    r.base = elapsed(r);
    r.since = null;
    r.paused = true;
    show(r);
  }, []);

  const resume = useCallback(() => {
    const r = rec.current;
    if (!r || !r.paused || r.finishing) return;
    audio.resumeVAD();
    r.since = Date.now();
    r.paused = false;
    show(r);
  }, []);

  const toggleMic = useCallback(() => {
    const r = rec.current;
    if (!r || r.finishing) return;
    r.muted = !r.muted;
    audio.toggleMic(!r.muted);
    show(r);
  }, []);

  // a failed load keeps the queued speech in the worker, so a retry still transcribes it
  const retry = useCallback(() => rec.current && load(rec.current.stt), []);

  // frees the GPU for local notes; a no-op while recording
  const release = useCallback(() => {
    if (rec.current || starting.current || modelRef.current.key == null) return; // key is null once disposed
    svc.dispose();
    setM({ state: "idle", percent: null, key: null });
  }, []);

  const { key, ...publicModel } = model;
  return { model: publicModel, preload, release, live, elapsedMs, start, pause, resume, toggleMic, stop, retry };
}
