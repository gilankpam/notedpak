import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, RotateCw, Search, Sparkle } from "lucide-react";
import { cn } from "@/lib/utils";
import { editLine, formatClock, highlightParts, reviewSubtitle, speakerColor, taskAt, toggleTask } from "@/lib/meeting.js";
import { SpeakerName } from "@/components/speaker-name";

const label = "font-display text-[13px] font-semibold tracking-[0.08em] text-subtle uppercase";
const textBtn = "flex min-h-11 items-center text-[13px] font-medium text-link hover:text-link-hover disabled:opacity-50 md:min-h-0";
const list = "flex flex-col gap-1.5 pl-[18px] marker:text-placeholder";

function NotesBody({ markdown, readOnly, streaming, onToggle }) {
  const components = {
    h1: (p) => <h2 className={label}>{p.children}</h2>,
    h2: (p) => <h2 className={label}>{p.children}</h2>,
    h3: (p) => <h3 className={label}>{p.children}</h3>,
    ul: ({ node, className, ...p }) =>
      className === "contains-task-list" ? (
        <ul className="flex flex-col overflow-hidden rounded-xl border border-border" {...p} />
      ) : (
        <ul className={cn(list, "list-disc")} {...p} />
      ),
    ol: ({ node, className, ...p }) => <ol className={cn(list, "list-decimal")} {...p} />,
    input: () => null, // gfm's disabled checkbox; task rows render their own
    li: ({ node, className, children }) => {
      if (className !== "task-list-item") return <li>{children}</li>;
      const { index: n, checked } = taskAt(markdown, node.position.start.offset); // from the source: loose lists nest the input in a <p>
      return (
        <li className="list-none border-b border-border last:border-b-0">
          <label className="flex cursor-pointer items-start gap-3 px-3.5 py-3">
            <input
              type="checkbox"
              checked={checked}
              disabled={readOnly || n < 0}
              onChange={() => onToggle(n)}
              className="mt-1 size-4 flex-none accent-primary"
            />
            <span className="flex-1">{children}</span>
          </label>
        </li>
      );
    },
  };
  return (
    <div
      className={cn(
        "flex flex-col gap-2 [&_a]:text-link [&_a]:underline [&>:is(h2,h3):not(:first-child)]:mt-[18px]",
        streaming && "streaming",
      )}
    >
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}

function TranscriptLine({ line, query, readOnly, speakers, names, onNameSpeaker, onSave }) {
  const [editing, setEditing] = useState(false);
  const done = useRef(false);
  const close = (save, text) => {
    if (done.current) return; // the textarea's blur on unmount must not save after Escape
    done.current = true;
    setEditing(false);
    const t = text?.trim();
    if (save && t && t !== line.text) onSave(t);
  };
  const open = () => {
    done.current = false;
    setEditing(true);
  };

  const text = highlightParts(line.text, query).map((p, i) =>
    p.match ? <mark key={i} className="rounded-sm bg-primary/30 text-foreground">{p.text}</mark> : p.text,
  );
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline gap-2.5">
        {line.speaker != null && (
          <SpeakerName
            speaker={line.speaker}
            speakers={speakers}
            names={names}
            readOnly={readOnly}
            onName={(n) => onNameSpeaker(line.speaker, n)}
            className={cn("relative z-10 -my-2.5 py-2.5 text-xs font-semibold md:my-0 md:py-0", speakerColor(line.speaker))} /* above the line button's tap area */
          />
        )}
        <span className="font-mono text-[11.5px] text-muted-foreground">{formatClock(line.t)}</span>
      </div>
      {editing ? (
        <textarea
          autoFocus
          defaultValue={line.text}
          aria-label="Edit line"
          rows={Math.max(2, Math.ceil(line.text.length / 45))}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => close(true, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") close(false);
            else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              close(true, e.currentTarget.value);
            }
          }}
          className="w-full resize-y rounded-lg border border-primary bg-background px-2 py-1 text-foreground outline-none"
        />
      ) : readOnly ? (
        <p className="text-body">{text}</p>
      ) : (
        <button type="button" onClick={open} className="-my-2.5 rounded-md py-2.5 text-left text-body hover:text-foreground md:my-0 md:py-0" /* 44px tap target on phone */>
          {text}
        </button>
      )}
    </div>
  );
}

export function ReviewScreen({ meeting, finishing, writing, queued, notesError, elsewhere, names, onNameSpeaker, onUpdate, onRewrite, onCancelNotes }) {
  const notes = meeting.notes;
  const hasLines = meeting.lines.length > 0;
  const busy = finishing || !!writing || queued; // the notes are about to be (re)written: no notes edits
  const [editingNotes, setEditingNotes] = useState(false);
  const editing = editingNotes && !busy && !elsewhere;
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const rewrite = () => {
    if (notes?.edited && !window.confirm("Replace your edited notes with new ones?")) return;
    setEditingNotes(false);
    onRewrite();
  };
  const copy = () => navigator.clipboard.writeText(notes.markdown).then(() => setCopied(true), () => {});
  const setNotes = (patch, opts) => onUpdate((m) => ({ ...m, notes: { ...m.notes, ...patch(m.notes), edited: true } }), opts);

  const q = query.trim().toLowerCase();
  const lines = q ? meeting.lines.filter((l) => l.text.toLowerCase().includes(q)) : meeting.lines;
  const showMarkdown = notes?.markdown && !(writing && writing !== "writing");

  let status = null;
  if (finishing) status = "Finishing transcript…";
  else if (!hasLines && !elsewhere) status = "Nothing was transcribed";
  else if (queued) status = "Waiting to write notes…";
  else if (writing === "loading") status = "Loading notes model…";
  else if (writing === "thinking") status = "Thinking…";
  else if (!notes && meeting.status === "interrupted") status = "No notes yet."; // stopped ones get notes queued right away

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {meeting.status === "interrupted" && (
        <div role="status" className="border-b border-border bg-raised px-5 py-2.5 text-[13px] text-subtle md:px-8">
          Recording stopped when the page reloaded.
        </div>
      )}
      {elsewhere && (
        <div role="status" className="border-b border-border bg-badge px-5 py-2.5 text-[13px] text-badge-foreground md:px-8">
          Recording in another tab. Reload to see the latest.
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-5 border-b border-divider px-5 pt-5 pb-4 md:px-8 md:pt-7 md:pb-5">
        <div className="flex min-w-0 flex-1 basis-[280px] flex-col gap-2">
          <h1 className="font-display text-[26px] font-medium tracking-[-0.02em] md:text-[30px]">
            <input
              type="text"
              aria-label="Meeting name"
              value={meeting.title}
              placeholder="Untitled meeting"
              readOnly={elsewhere}
              autoComplete="off"
              onChange={(e) => {
                const title = e.target.value;
                onUpdate((m) => ({ ...m, title }), { debounceMs: 500 });
              }}
              className="w-full rounded-md bg-transparent text-foreground outline-none placeholder:text-placeholder"
            />
          </h1>
          <span className="text-[13px] text-subtle">{reviewSubtitle(meeting)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={rewrite}
            disabled={elsewhere || busy || !hasLines}
            className="flex h-11 items-center gap-2 rounded-[10px] border border-input bg-raised px-3.5 text-[13.5px] font-medium text-foreground enabled:hover:bg-input disabled:opacity-50 md:h-10"
          >
            <RotateCw className="size-[15px]" strokeWidth={1.8} aria-hidden="true" />
            {notes ? "Rewrite notes" : "Write notes"}
          </button>
          <button
            type="button"
            onClick={copy}
            disabled={!notes?.markdown}
            className="flex h-11 items-center gap-2 rounded-[10px] bg-foreground px-4 text-[13.5px] font-semibold text-background disabled:opacity-50 md:h-10"
          >
            {copied ? <Check className="size-[15px]" strokeWidth={2.2} aria-hidden="true" /> : <Copy className="size-[15px]" strokeWidth={2} aria-hidden="true" />}
            <span aria-live="polite">{copied ? "Copied" : "Copy as Markdown"}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
        <article
          aria-label="Notes"
          className="flex min-w-0 flex-col gap-[26px] px-5 pt-6 pb-8 text-[15px] leading-[1.6] md:px-8 md:pt-7 md:pb-10 lg:flex-[3] lg:overflow-y-auto"
        >
          {notes && !elsewhere && (
            <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <Sparkle className="size-3.5 flex-none text-speaker-1" strokeWidth={2} aria-hidden="true" />
              <span className="flex-1">
                Written by {notes.model}
                {!busy && " · edit anything"}
              </span>
              {!busy && (
                <button type="button" onClick={() => setEditingNotes(!editing)} className={textBtn}>
                  {editing ? "Done" : "Edit"}
                </button>
              )}
            </div>
          )}

          {status && <p role="status" className="text-muted-foreground">{status}</p>}

          {editing ? (
            <textarea
              aria-label="Notes (Markdown)"
              value={notes.markdown}
              onChange={(e) => {
                const markdown = e.target.value;
                setNotes(() => ({ markdown }), { debounceMs: 500 });
              }}
              className="min-h-[50vh] w-full resize-y rounded-xl border border-input bg-panel p-4 font-mono text-[13.5px] leading-[1.6] text-foreground outline-none focus-visible:border-primary"
            />
          ) : (
            showMarkdown && (
              <NotesBody
                markdown={notes.markdown}
                readOnly={elsewhere || busy}
                streaming={writing === "writing"}
                onToggle={(n) => setNotes((cur) => ({ markdown: toggleTask(cur.markdown, n) }))}
              />
            )
          )}

          {!editing && !elsewhere && hasLines && (
            writing ? (
              <div className="flex items-center gap-4">
                {writing === "writing" && <span role="status" className="text-[12.5px] text-muted-foreground">Writing…</span>}
                <button type="button" onClick={onCancelNotes} className={textBtn}>Cancel</button>
              </div>
            ) : busy ? null : notesError ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <p role="alert" className="text-destructive">{notesError}</p>
                <button type="button" onClick={rewrite} className={textBtn}>Try again</button>
              </div>
            ) : (
              notes && !notes.complete && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <p className="text-subtle">Notes were interrupted</p>
                  <button type="button" onClick={rewrite} className={textBtn}>Rewrite notes</button>
                </div>
              )
            )
          )}
        </article>

        <aside aria-label="Transcript" className="flex min-w-0 flex-col border-t border-border bg-panel lg:flex-[2] lg:border-t-0 lg:border-l">
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[15px] font-semibold">Transcript</h2>
              {!elsewhere && hasLines && <span className="text-[12.5px] text-muted-foreground">Click any line to fix it</span>}
            </div>
            <label className="flex h-11 items-center gap-2 rounded-[10px] border border-input bg-background px-3 text-muted-foreground focus-within:border-primary md:h-[38px]">
              <Search className="size-[15px] flex-none" strokeWidth={2} aria-hidden="true" />
              <span className="sr-only">Search transcript</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search transcript"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none"
              />
            </label>
          </div>
          <div className="flex flex-col gap-4 px-5 py-4 text-[13.5px] leading-[1.6] lg:flex-1 lg:overflow-y-auto">
            {lines.map((l) => (
              <TranscriptLine
                key={l.id}
                line={l}
                query={q}
                readOnly={elsewhere}
                speakers={meeting.speakers}
                names={names}
                onNameSpeaker={onNameSpeaker}
                onSave={(text) => onUpdate((m) => editLine(m, l.id, text))}
              />
            ))}
            {q && lines.length === 0 && <p className="text-muted-foreground">No lines match.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
