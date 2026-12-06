import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { railLabel } from "@/lib/meeting.js";
import { meetingHash } from "@/lib/route.js";

const item = "flex min-h-11 rounded-[10px] px-3 py-2.5 text-foreground hover:bg-[#1A1C20] md:min-h-0";

export function MeetingRail({ meetings, activeId, liveId, canStartNew, onDelete, onNavigate }) {
  const now = Date.now();
  const live = meetings.find((m) => m.id === liveId);
  const earlier = meetings.filter((m) => m.id !== liveId);

  const confirmDelete = (m) => {
    if (window.confirm(`Delete "${m.title || "Untitled meeting"}"? This can't be undone.`)) onDelete(m.id);
  };

  return (
    <nav aria-label="Meetings" className="flex min-h-full flex-col gap-1 px-3 py-4">
      {canStartNew && (
        <a
          href="#/"
          onClick={onNavigate}
          aria-current={activeId === null ? "page" : undefined}
          className={cn(item, "items-center gap-2.5 font-medium", activeId === null && "bg-muted hover:bg-muted")}
        >
          <Plus className="size-4" aria-hidden="true" />
          New meeting
        </a>
      )}
      {live && (
        <a
          href={meetingHash(live.id)}
          onClick={onNavigate}
          aria-current={activeId === live.id ? "page" : undefined}
          className={cn(item, "flex-col gap-[3px]", activeId === live.id && "bg-muted hover:bg-muted")}
        >
          <span className="truncate font-medium">{live.title || "Untitled meeting"}</span>
          <span className="flex items-center gap-1.5 text-[12.5px] text-link">
            <span className="size-1.5 rounded-full bg-primary motion-safe:animate-blink" aria-hidden="true" />
            Recording now
          </span>
        </a>
      )}
      {earlier.length > 0 && (
        <div className="px-3 pt-5 pb-2 text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">Earlier</div>
      )}
      {earlier.map((m) => {
        const active = activeId === m.id;
        const title = m.title || "Untitled meeting";
        return (
          <div key={m.id} className="group relative">
            <a
              href={meetingHash(m.id)}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(item, "flex-col gap-[3px] pr-12", active && "bg-muted hover:bg-muted")}
            >
              <span className="truncate font-medium">{title}</span>
              <span className="text-[12.5px] text-muted-foreground">{railLabel(m, now)}</span>
            </a>
            {m.status !== "recording" && (
              <button
                type="button"
                aria-label={`Delete ${title}`}
                onClick={() => confirmDelete(m)}
                className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-secondary hover:text-destructive focus-visible:opacity-100 md:size-8 [@media(hover:none)]:opacity-100"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
      <div className="flex-1" />
      <p className="mx-3 mt-4 mb-1 text-xs leading-normal text-muted-foreground">Saved in this browser only.</p>
    </nav>
  );
}
