import { useEffect, useReducer, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { MeetingRail } from "@/components/meeting-rail";
import { ReadyScreen } from "@/components/ready-screen";
import { RecordingScreen } from "@/components/recording-screen";
import { ReviewScreen } from "@/components/review-screen";
import { SettingsScreen } from "@/components/settings-screen";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useMeetings } from "@/hook/meetings.js";
import { useRecorder } from "@/hook/recorder.js";
import { useNotes } from "@/hook/notes.js";
import { useVoices } from "@/hook/voices.js";
import { parseHash, meetingHash } from "@/lib/route.js";
import { loadSettings } from "@/lib/settings.js";

const micOnly = typeof navigator !== "undefined" && !navigator.mediaDevices?.getDisplayMedia;

export default function App() {
  const meetings = useMeetings();
  const voices = useVoices(meetings);
  const recorder = useRecorder(meetings, voices);
  const notes = useNotes(meetings);
  const [route, setRoute] = useState(() => parseHash(location.hash));
  const [menuOpen, setMenuOpen] = useState(false);
  const [startError, setStartError] = useState(null);
  const settings = loadSettings(); // read per render so changes made in Settings show on return

  const backHash = useRef("#/"); // last non-settings hash, where Settings returns to
  if (route.view !== "settings") backHash.current = location.hash || "#/";

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash(location.hash));
      setMenuOpen(false);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const live = recorder.live;
  const liveId = live?.meetingId ?? null;

  // Meeting ids waiting for notes: write() cancels a running job, so a meeting stopped while another's
  // notes stream (API model) waits its turn
  const notesQueue = useRef([]);
  const [, queueChanged] = useReducer((n) => n + 1, 0); // re-render so Review sees "waiting" ids
  const localQueued = () => notesQueue.current.length > 0 && settings.llm.type === "local";
  const canPreload = () => route.view === "ready" && !notes.busyLocal && !localQueued();

  // busyLocal going false re-triggers this once local notes finish
  useEffect(() => {
    if (canPreload()) recorder.preload();
  }, [route.view, notes.busyLocal]);

  // true from the moment write() is called, so two drains in one commit can't cancel each other's job
  const notesBusy = useRef(false);
  notesBusy.current = !!notes.writing;
  const writeNextNotes = () => {
    const before = notesQueue.current.length;
    const local = settings.llm.type === "local";
    // a local notes model waits for the recording to end: one model on the GPU at a time
    while (!notesBusy.current && !(local && liveId) && notesQueue.current.length) {
      const m = meetings.get(notesQueue.current.shift()); // skips meetings deleted while queued
      if (m?.lines.length) {
        if (local) recorder.release(); // drop the Ready screen's preloaded speech model
        notes.write(m);
        notesBusy.current = true;
        break;
      }
    }
    if (notesQueue.current.length !== before) queueChanged();
  };
  // Rewrite and Stop both queue: write() would cancel another meeting's running notes
  const enqueueNotes = (id) => {
    if (!notesQueue.current.includes(id)) notesQueue.current.push(id);
    queueChanged();
    writeNextNotes();
  };
  useEffect(writeNextNotes, [notes.writing, liveId]);

  // Stop and the browser's "Stop sharing" both end here: once the transcript is final, write the notes
  const prevLiveId = useRef(null);
  useEffect(() => {
    const prev = prevLiveId.current;
    prevLiveId.current = liveId;
    if (!prev || liveId) return;
    if (meetings.get(prev)?.lines.length) enqueueNotes(prev);
    else if (canPreload()) recorder.preload();
  }, [liveId]);

  const notesMeeting = notes.busyLocal ? meetings.get(notes.writing.meetingId) : null;
  const startBlocked = live
    ? "A meeting is recording"
    : notes.busyLocal
      ? `Finishing notes for ${notesMeeting?.title || "Untitled meeting"}`
      : null;

  const onStart = async (title) => {
    setStartError(null);
    const res = await recorder.start(title);
    if (res.error) setStartError(res.error);
    else location.hash = meetingHash(res.id);
  };

  const onDelete = (id) => {
    if (notes.writing?.meetingId === id) notes.cancel();
    meetings.remove(id);
    if (route.id === id) location.hash = "#/";
  };

  const activeId = route.view === "meeting" ? route.id : route.view === "ready" ? null : undefined;
  const rail = (
    <MeetingRail
      meetings={meetings.meetings}
      activeId={activeId}
      liveId={liveId}
      canStartNew={!live}
      onDelete={onDelete}
      onNavigate={() => setMenuOpen(false)}
    />
  );

  const voiceNames = voices.voices.map((v) => v.name);
  const settingsView = route.view === "settings";
  const meeting = route.view === "meeting" ? meetings.meetings.find((m) => m.id === route.id) : null;
  const pageTitle = meeting ? `notedpak - ${meeting.title || "Untitled meeting"}` : "notedpak";
  useEffect(() => void (document.title = pageTitle), [pageTitle]);

  let screen;
  if (route.view === "settings") {
    screen = <SettingsScreen voices={voices} onDone={() => (location.hash = backHash.current)} />;
  } else if (route.view === "meeting") {
    if (!meeting) {
      screen = meetings.loaded && <p className="p-8 text-subtle">This meeting isn't saved in this browser.</p>;
    } else if (liveId === meeting.id && !live.finishing) {
      screen = (
        <RecordingScreen
          meeting={meeting}
          live={live}
          elapsedMs={recorder.elapsedMs}
          model={recorder.model}
          speakersOn={live.diarize}
          names={voiceNames}
          onNameSpeaker={(i, n) => voices.name(meeting.id, i, n)}
          onPause={recorder.pause}
          onResume={recorder.resume}
          onToggleMic={recorder.toggleMic}
          onStop={recorder.stop}
          onRetry={recorder.retry}
        />
      );
    } else {
      const id = meeting.id;
      screen = (
        <ReviewScreen
          key={id}
          meeting={meeting}
          finishing={liveId === id && live.finishing}
          writing={notes.writing?.meetingId === id ? notes.writing.phase : null}
          queued={notesQueue.current.includes(id)}
          notesError={notes.error?.meetingId === id ? notes.error.message : null}
          elsewhere={meeting.status === "recording" && liveId !== id}
          names={voiceNames}
          onNameSpeaker={(i, n) => voices.name(id, i, n)}
          onUpdate={(fn, opts) => meetings.update(id, fn, opts)}
          onRewrite={() => enqueueNotes(id)}
          onCancelNotes={notes.cancel}
        />
      );
    }
  } else {
    screen = (
      <ReadyScreen
        model={recorder.model}
        settings={settings}
        micOnly={micOnly}
        startBlocked={startBlocked}
        startError={startError}
        onStart={onStart}
      />
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      {!settingsView && <AppHeader onMenu={() => setMenuOpen(true)} />}
      {meetings.saveError && (
        <div role="alert" className="border-b border-border bg-badge px-5 py-2.5 text-[13px] text-badge-foreground">
          {meetings.saveError}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {!settingsView && <aside className="hidden w-60 flex-none overflow-y-auto border-r border-border md:block">{rail}</aside>}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{screen}</main>
      </div>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="top-0 left-0 h-dvh w-[300px] max-w-[85vw] translate-x-0 translate-y-0 gap-0 overflow-y-auto border-r border-border bg-panel p-0 pt-12 sm:rounded-none"
        >
          <DialogTitle className="sr-only">Meetings</DialogTitle>
          {rail}
        </DialogContent>
      </Dialog>
    </div>
  );
}
