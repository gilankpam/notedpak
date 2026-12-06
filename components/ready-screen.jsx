import { useState } from "react";
import { Monitor } from "lucide-react";
import { Waveform } from "@/components/app-header";
import { notesModelLabel, notesModelWhere } from "@/lib/settings.js";

const START_ERRORS = {
  denied: "Recording needs permission to capture a tab and your mic.",
  "no-tab-audio": "Pick a tab and tick “Share tab audio”, or there's nothing to transcribe.",
};

const NotesIcon = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" {...props}>
    <path d="M4 6h16M4 12h10M4 18h13" />
  </svg>
);

const row = "flex items-center gap-3.5 px-[18px] py-4";
const rowIcon = "size-[18px] flex-none text-subtle";
const hint = "text-[12.5px] text-muted-foreground";

function ModelStatus({ model }) {
  if (model.state === "loading") {
    return <span className="font-mono text-[12.5px] text-link">Downloading {model.percent ?? 0}%</span>;
  }
  if (model.state === "ready") return <span className="font-mono text-[12.5px] text-success">Ready</span>;
  if (model.state === "error") return null;
  return <span className={hint}>Not loaded yet</span>;
}

export function ReadyScreen({ model, settings, micOnly, startBlocked, startError, onStart }) {
  const [title, setTitle] = useState("");
  const [starting, setStarting] = useState(false);

  const start = async () => {
    setStarting(true);
    try {
      await onStart(title.trim());
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-12">
      <div className="flex w-full max-w-[640px] flex-col gap-10">
        <div className="flex flex-col gap-2.5">
          <label htmlFor="title" className="text-[12.5px] text-subtle">Meeting name</label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !startBlocked && !starting && start()}
            placeholder="Untitled meeting"
            autoComplete="off"
            className="w-full border-b border-input bg-transparent pt-1.5 pb-3 font-display text-[32px] font-medium tracking-[-0.02em] text-foreground outline-none placeholder:text-placeholder focus-visible:border-primary focus-visible:outline-none sm:text-[40px]"
          />
          <span className="text-[13px] text-muted-foreground">The name helps the AI write the notes. You can change it later.</span>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={start}
            disabled={!!startBlocked || starting}
            aria-label="Start recording"
            aria-describedby="start-help"
            className="flex size-24 flex-none items-center justify-center rounded-full bg-primary transition-[transform,box-shadow] duration-150 enabled:hover:scale-[1.03] enabled:hover:shadow-[0_0_0_10px_rgba(255,122,69,.12)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="size-[30px] rounded-full bg-primary-foreground" />
          </button>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="font-display text-[22px] font-medium">Start recording</span>
            <span id="start-help" className="leading-normal text-subtle">
              {startBlocked ? (
                startBlocked
              ) : micOnly ? (
                "Your browser will ask for your microphone."
              ) : (
                <>
                  Your browser will ask which tab or screen to capture.
                  <br />
                  Pick the meeting tab and tick “Share tab audio”.
                </>
              )}
            </span>
          </div>
          {startError && (
            <p role="alert" className="w-full text-destructive">
              {START_ERRORS[startError] ?? startError}
            </p>
          )}
        </div>

        <section aria-label="Setup" className="overflow-hidden rounded-[14px] border border-border">
          <div className={`${row} border-b border-border`}>
            <Monitor className={rowIcon} strokeWidth={1.8} aria-hidden="true" />
            <div className="flex flex-1 flex-col gap-0.5">
              <span className="font-medium">Meeting audio</span>
              <span className={hint}>{micOnly ? "Microphone only" : "Tab audio + your microphone"}</span>
            </div>
            <span className={`${hint} text-right`}>Chosen when you start</span>
          </div>

          <div className={`${row} border-b border-border`}>
            <Waveform className={rowIcon} strokeWidth="1.8" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <span className="font-medium">
                  {model.label} <span className="font-normal text-muted-foreground">· {model.size}</span>
                </span>
                <ModelStatus model={model} />
              </div>
              {model.state === "loading" && (
                <>
                  <div
                    role="progressbar"
                    aria-label="Transcription model download"
                    aria-valuenow={model.percent ?? 0}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-1 overflow-hidden rounded bg-[#23272C]"
                  >
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${model.percent ?? 0}%` }} />
                  </div>
                  <span className={hint}>
                    Downloaded once, then kept in your browser. You can start now; recording begins when it’s done.
                  </span>
                </>
              )}
              {model.state === "error" && (
                <span role="alert" className="text-[12.5px] text-destructive">{model.error}</span>
              )}
            </div>
          </div>

          <div className={row}>
            <NotesIcon className={rowIcon} />
            <div className="flex flex-1 flex-col gap-0.5">
              <span className="font-medium">Notes by {notesModelLabel(settings)}</span>
              <span className={hint}>{notesModelWhere(settings)}</span>
            </div>
            <a href="#/settings" className="flex min-h-11 items-center text-[13px] text-link hover:text-link-hover md:min-h-0">
              Change
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
