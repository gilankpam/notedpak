import { Lock, Menu, Settings } from "lucide-react";

// The design's waveform; lucide's AudioLines has different bars
export const Waveform = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" {...props}>
    <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
  </svg>
);

const iconButton =
  "flex size-11 items-center justify-center rounded-[10px] text-subtle hover:bg-muted hover:text-foreground md:size-10";

export function AppHeader({ onMenu }) {
  return (
    <header className="flex h-14 flex-none items-center gap-2 border-b border-border px-3 sm:gap-4 md:px-5">
      <button type="button" onClick={onMenu} aria-label="Meetings" className={`${iconButton} md:hidden`}>
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <a href="#/" className="flex items-center gap-2.5 text-foreground">
        <Waveform className="size-[22px] text-primary" />
        <span className="font-display text-[17px] font-semibold tracking-[-0.01em]">notedpak</span>
      </a>
      <div className="flex-1" />
      <div className="hidden items-center gap-2 rounded-full border border-input px-3 py-1.5 text-[12.5px] text-subtle sm:flex">
        <Lock className="size-3.5" aria-hidden="true" />
        Transcribed in your browser
      </div>
      <a href="#/settings" aria-label="Settings" className={iconButton}>
        <Settings className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
      </a>
    </header>
  );
}
