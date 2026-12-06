import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatClock, speakerColor, speakerCount } from "@/lib/meeting.js";
import { SpeakerName } from "@/components/speaker-name";

const BAR_DELAYS = ["[animation-delay:-.2s]!", "[animation-delay:-.6s]!", "[animation-delay:-.1s]!", "[animation-delay:-.8s]!", "[animation-delay:-.4s]!"];

const PauseIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);
const PlayIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M8 5v14l11-7z" />
  </svg>
);
const MicIcon = ({ muted, ...props }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <rect x="9" y="3" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    {muted && <path d="M3 3l18 18" />}
  </svg>
);
const StopSquare = () => <span className="size-3 rounded-[3px] bg-primary-foreground" aria-hidden="true" />;

function Status({ paused, children }) {
  return paused ? (
    <span className="flex items-center gap-2 font-medium text-foreground">
      <span className="size-2 rounded-[2px] bg-subtle" aria-hidden="true" />
      Paused
    </span>
  ) : (
    <span className="flex items-center gap-2 font-medium text-link">
      <span className="size-2 rounded-full bg-primary motion-safe:animate-blink" aria-hidden="true" />
      {children}
    </span>
  );
}

function Line({ time, speaker, speakers, names, onNameSpeaker, timeClass, textClass, children }) {
  const name = speaker != null && (
    <SpeakerName
      speaker={speaker}
      speakers={speakers}
      names={names}
      onName={(n) => onNameSpeaker(speaker, n)}
      className={cn("font-semibold", speakerColor(speaker))}
    />
  );
  return (
    <div className="flex flex-col gap-0.5 md:grid md:grid-cols-[64px_1fr] md:gap-4">
      <div className="flex items-baseline gap-2.5 md:contents">
        {name && <span className="text-xs md:hidden">{name}</span>}
        <span className={cn("font-mono text-[11.5px] md:pt-[3px] md:text-[12.5px]", timeClass)}>{time}</span>
      </div>
      <div className="flex flex-col gap-1">
        {name && <span className="hidden text-[12.5px] md:block">{name}</span>}
        <p className={textClass}>{children}</p>
      </div>
    </div>
  );
}

export function RecordingScreen({ meeting, live, elapsedMs, model, speakersOn, names, onNameSpeaker, onPause, onResume, onToggleMic, onStop, onRetry }) {
  const { paused, muted, micOnly, pendingText } = live;
  const lines = meeting.lines;
  const title = meeting.title || "Untitled meeting";

  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const clock = formatClock(elapsedMs());

  // follow new lines unless the user scrolled up
  const scroller = useRef(null);
  const following = useRef(true);
  const onScroll = (e) => {
    const el = e.currentTarget;
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, pendingText]);

  const source = muted ? "Your mic is muted" : micOnly ? "Mic only" : "Tab audio + mic";
  const n = speakerCount(lines);
  const loading = model.state === "loading" && lines.length === 0;
  const pauseLabel = paused ? "Resume" : "Pause";
  const togglePause = paused ? onResume : onPause;
  const stop = () => {
    if (model.state !== "error" || confirm("The speech model didn't load, so nothing has been transcribed yet. Stop anyway?")) onStop();
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* phone header */}
      <div className="flex flex-col gap-3.5 border-b border-divider px-5 pt-5 pb-4 md:hidden">
        <div className="flex items-center justify-between text-[13px]">
          <Status paused={paused}>{micOnly ? "Recording · mic only" : "Recording"}</Status>
          <span className="font-mono text-[22px] font-medium" role="timer" aria-label="Elapsed">{clock}</span>
        </div>
        <h1 className="font-display text-[26px] font-medium tracking-[-0.02em] break-words">{title}</h1>
        {muted && <span className="text-[13px] text-subtle">Your mic is muted</span>}
      </div>

      {/* desktop header */}
      <div className="hidden flex-wrap items-end justify-between gap-6 border-b border-divider px-8 pt-7 pb-5 md:flex">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="font-display text-[30px] font-medium tracking-[-0.02em] break-words">{title}</h1>
          <div className="flex flex-wrap items-center gap-3.5 text-[13px] text-subtle">
            <Status paused={paused}>Recording</Status>
            {speakersOn && <span>{n} speaker{n === 1 ? "" : "s"} so far</span>}
            <span>{source}</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex h-7 items-end gap-[3px]" aria-hidden="true">
            {BAR_DELAYS.map((d) => (
              <span
                key={d}
                className={cn(
                  "h-7 w-1 origin-bottom rounded-sm bg-primary",
                  paused ? "scale-y-[.35]" : cn("motion-safe:animate-level", d),
                )}
              />
            ))}
          </div>
          <span className="font-mono text-[30px] font-medium tracking-[-0.02em]" role="timer" aria-label="Elapsed">{clock}</span>
        </div>
      </div>

      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto px-5 py-5 md:px-8 md:pt-7 md:pb-[140px]">
        <div className="mx-auto flex max-w-[760px] flex-col gap-[18px] text-[15px] leading-[1.6] md:gap-[22px] md:text-[15.5px] md:leading-[1.65]">
          {model.error && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p role="alert" className="text-sm text-destructive">{model.error}</p>
              {model.state === "error" && (
                <button type="button" onClick={onRetry} className="flex min-h-11 items-center text-[13px] font-medium text-link hover:text-link-hover md:min-h-0">Retry</button>
              )}
            </div>
          )}
          {loading && (
            <p className="font-mono text-[13px] text-link" role="status">
              Loading {model.label} {model.percent ?? 0}%
            </p>
          )}
          {lines.map((l) => (
            <Line key={l.id} time={formatClock(l.t)} speaker={speakersOn ? l.speaker : null} speakers={meeting.speakers} names={names} onNameSpeaker={onNameSpeaker} timeClass="text-muted-foreground" textClass="text-body">
              {l.text}
            </Line>
          ))}
          {pendingText && (
            <Line time="" timeClass="text-link" textClass="text-foreground">
              {pendingText}
              <span className="ml-[3px] inline-block h-[1.1em] w-0.5 bg-primary align-[-3px] motion-safe:animate-caret" aria-hidden="true" />
            </Line>
          )}
          {!loading && !model.error && lines.length === 0 && !pendingText && (
            <p className="text-muted-foreground">{paused ? "Paused." : "Listening…"}</p>
          )}
        </div>
      </div>

      {/* desktop dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-6 hidden justify-center px-4 md:flex">
        <div
          role="toolbar"
          aria-label="Recording controls"
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-[18px] border border-input bg-raised p-2 shadow-[0_18px_40px_rgba(0,0,0,.45)]"
        >
          <Button variant="secondary" onClick={togglePause} className="h-12 gap-2.5 rounded-xl px-[18px] hover:bg-input">
            {paused ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}
            {pauseLabel}
          </Button>
          <Button variant="secondary" onClick={onToggleMic} className="h-12 gap-2.5 rounded-xl px-[18px] hover:bg-input">
            <MicIcon muted={muted} className="size-[17px]" />
            {muted ? "Unmute mic" : "Mute mic"}
          </Button>
          <span className="mx-1 h-7 w-px bg-input" aria-hidden="true" />
          <Button onClick={stop} className="h-12 gap-2.5 rounded-xl px-5 font-semibold hover:bg-primary-hover">
            <StopSquare />
            Stop &amp; write notes
          </Button>
        </div>
      </div>

      {/* phone dock */}
      <div className="flex flex-col gap-3 border-t border-border bg-panel px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] md:hidden">
        <div role="toolbar" aria-label="Recording controls" className="flex gap-2.5">
          <Button variant="secondary" onClick={togglePause} aria-label={pauseLabel} className="size-14 flex-none rounded-2xl p-0 hover:bg-input">
            {paused ? <PlayIcon className="size-[18px]" /> : <PauseIcon className="size-[18px]" />}
          </Button>
          <Button
            variant="secondary"
            onClick={onToggleMic}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            className="size-14 flex-none rounded-2xl p-0 hover:bg-input"
          >
            <MicIcon muted={muted} className="size-[19px]" />
          </Button>
          <Button onClick={stop} className="h-14 flex-1 gap-2.5 rounded-2xl text-[15px] font-semibold hover:bg-primary-hover">
            <StopSquare />
            Stop &amp; write notes
          </Button>
        </div>
        {micOnly && (
          <span className="text-center text-xs text-muted-foreground">Phones can’t share tab audio, so only your mic is recorded.</span>
        )}
      </div>
    </div>
  );
}
