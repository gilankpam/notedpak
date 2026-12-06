import { useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { speakerLabel } from "@/lib/meeting.js";

// Enter saves even an unchanged name: that is how a guessed name is confirmed. Blur saves only a change.
export function SpeakerName({ speaker, speakers, names, readOnly, onName, className }) {
  const [editing, setEditing] = useState(false);
  const done = useRef(false);
  const opened = useRef(""); // the name when the editor opened; a guess may arrive while it is open
  const listId = useId();
  const entry = speakers?.[speaker];
  const label = speakerLabel(speaker, speakers);

  if (speaker === "you" || readOnly) return <span className={className}>{label}</span>;

  const close = (save, value) => {
    if (done.current) return; // the blur that follows Escape/Enter must not save again
    done.current = true;
    setEditing(false);
    if (save) onName(value);
  };

  if (editing) {
    return (
      <>
        <input
          autoFocus
          defaultValue={opened.current}
          list={listId}
          aria-label="Speaker name"
          placeholder={label}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => close(e.currentTarget.value.trim() !== opened.current, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") close(false);
            else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              close(true, e.currentTarget.value);
            }
          }}
          className={cn("w-40 rounded-md border border-primary bg-background px-1.5 text-foreground outline-none", className)}
        />
        <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={() => { done.current = false; opened.current = entry?.name ?? ""; setEditing(true); }}
      title={entry?.auto ? "Guessed from a saved voice — click to confirm or change" : "Click to name this speaker"}
      className={cn("rounded-sm text-left hover:underline", className, entry?.auto && "font-normal opacity-70")}
    >
      {entry?.auto ? `${label}?` : label}
    </button>
  );
}
