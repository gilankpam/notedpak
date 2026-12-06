import { useEffect, useState } from "react";
import { Item as RadioCard } from "@radix-ui/react-radio-group";
import { Check, ChevronLeft } from "lucide-react";
import { ASR_LANGUAGES, ASR_MODELS, DEFAULT_ASR_MODEL, getAsrModel } from "@/lib/asr-models.js";
import { DEFAULT_NOTES_PROMPT } from "@/lib/notes-models.js";
import { LOCAL_NOTES_MODELS, checkWebGPU, loadSettings, saveSettings } from "@/lib/settings.js";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const LOAD = { Lightest: 1, Light: 2, Heavy: 3, Heaviest: 4 };

const langName = new Intl.DisplayNames(["en"], { type: "language" });
const LANGUAGES = ASR_LANGUAGES.map((code) => ({ code, label: langName.of(code) })).sort((a, b) => a.label.localeCompare(b.label));

const card =
  "group flex w-full flex-col items-stretch gap-2.5 rounded-[14px] border-[1.5px] border-border bg-card px-[18px] py-4 text-left text-foreground transition-colors hover:border-input data-[state=checked]:border-primary data-[state=checked]:bg-selected focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed";
const field = "h-[42px] rounded-[10px] bg-background px-3 font-mono text-[13.5px]";
const fieldLabel = "text-[13px] font-normal leading-normal text-subtle";

const Dot = () => (
  <span
    aria-hidden="true"
    className="size-[18px] flex-none rounded-full border-[1.5px] border-placeholder group-data-[state=checked]:border-[5px] group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary-foreground"
  />
);

const Section = ({ id, title, intro, children }) => (
  <section aria-labelledby={id} className="flex flex-col gap-5">
    <div className="flex flex-col gap-1.5">
      <h2 id={id} className="font-display text-[22px] font-medium">{title}</h2>
      <p className="leading-[1.55] text-subtle">{intro}</p>
    </div>
    {children}
  </section>
);

export function SettingsScreen({ voices, onDone }) {
  const [s, setS] = useState(loadSettings);
  const [gpu, setGpu] = useState(null);
  useEffect(() => {
    checkWebGPU().then(setGpu);
  }, []);

  const setStt = (patch) => setS((p) => ({ ...p, stt: { ...p.stt, ...patch } }));
  const setLlm = (patch) => setS((p) => ({ ...p, llm: { ...p.llm, ...patch } }));
  const setApi = (patch) => setS((p) => ({ ...p, llm: { ...p.llm, openai: { ...p.llm.openai, ...patch } } }));
  const save = () => {
    saveSettings(s);
    onDone();
  };
  const gpuOff = gpu && !gpu.ok;
  const multilingual = getAsrModel(s.stt.model).multilingual;

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-14 flex-none items-center gap-4 border-b border-border px-3 sm:px-5">
        <button
          type="button"
          onClick={onDone}
          className="flex h-11 items-center gap-1.5 rounded-[10px] pr-3 pl-2 font-medium text-foreground hover:bg-accent"
        >
          <ChevronLeft className="size-[18px]" aria-hidden="true" />
          Back
        </button>
        <h1 className="font-display text-[17px] font-semibold">Settings</h1>
      </header>

      <div className="flex-1 px-4 pt-10 pb-24 sm:px-6">
        <div className="mx-auto flex max-w-[880px] flex-col gap-14">
          <Section
            id="t-stt"
            title="Transcription"
            intro="Speech models run in this browser. Bigger models catch more words but need a stronger computer and a longer first download. A change applies from your next recording."
          >
            <RadioGroup
              aria-label="Speech model"
              value={s.stt.model}
              onValueChange={(model) => setStt({ model })}
              className="grid-cols-[repeat(auto-fit,minmax(min(250px,100%),1fr))] gap-3"
            >
              {ASR_MODELS.map((m) => {
                const load = LOAD[m.performance] ?? 1;
                return (
                  <RadioCard key={m.id} value={m.id} className={card}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-semibold">{m.label}</span>
                      <Dot />
                    </span>
                    <span className="flex items-center gap-2.5 text-[12.5px] text-subtle">
                      <span className="font-mono">{m.size}</span>
                      <span aria-hidden="true" className="size-[3px] rounded-full bg-placeholder" />
                      <span>{m.performance}</span>
                    </span>
                    <span aria-hidden="true" className="flex gap-1">
                      {[1, 2, 3, 4].map((i) => (
                        <span key={i} className={`h-1 flex-1 rounded-sm ${i <= load ? "bg-subtle" : "bg-input"}`} />
                      ))}
                    </span>
                    {m.id === DEFAULT_ASR_MODEL && <span className="text-xs text-speaker-1">Recommended to start</span>}
                  </RadioCard>
                );
              })}
            </RadioGroup>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lang" className={fieldLabel}>Spoken language</Label>
              <select
                id="lang"
                value={s.stt.language}
                onChange={(e) => setStt({ language: e.target.value })}
                disabled={!multilingual}
                aria-describedby="lang-hint"
                className="h-[42px] w-full max-w-[320px] rounded-[10px] border border-input bg-background px-3 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="auto">Auto-detect</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
              <span id="lang-hint" className="text-[12.5px] text-muted-foreground">
                {multilingual
                  ? "Auto-detect checks each phrase, which adds a little processing. Pick a language if it guesses wrong."
                  : "This model only understands English. Choose a Whisper model (not Distil) for other languages."}
              </span>
            </div>

            <label htmlFor="diarize" className="flex cursor-pointer items-start gap-3.5 rounded-[14px] border border-border px-[18px] py-4">
              <Checkbox
                id="diarize"
                checked={s.stt.enableDiarization}
                onCheckedChange={(v) => setStt({ enableDiarization: v === true })}
                className="mt-0.5 size-[18px] rounded-[5px]"
              />
              <span className="flex flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  Label speakers
                  <span className="rounded-full bg-badge px-2 py-0.5 text-[11.5px] font-semibold text-badge-foreground">Experimental</span>
                </span>
                <span className="text-[13px] leading-normal text-subtle">
                  Tells voices apart as “Speaker 1”, “Speaker 2”; your own mic is “You” when you share a tab. Click a speaker to name them; named voices are remembered on this device. Uses much more processing and can mix speakers up.
                </span>
              </span>
            </label>

            {voices.voices.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Saved voices</span>
                <ul className="flex flex-col overflow-hidden rounded-[14px] border border-border">
                  {voices.voices.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2 border-b border-border py-1.5 pr-2 pl-[18px] last:border-b-0">
                      <span>{v.name}</span>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Delete voice ${v.name}`} onClick={() => voices.remove(v.id)}>
                        Delete
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>

          <Section id="t-llm" title="Notes" intro="Choose what writes your meeting notes from the transcript.">
            <RadioGroup
              aria-label="Notes model"
              value={s.llm.type}
              onValueChange={(type) => setLlm({ type })}
              className="grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] gap-3"
            >
              <RadioCard value="local" disabled={gpuOff} className={card}>
                <span className="flex items-center justify-between group-disabled:opacity-60">
                  <span className="text-[15px] font-semibold">On this device</span>
                  <Dot />
                </span>
                <span className="text-[13px] leading-normal text-subtle group-disabled:opacity-60">Private and free. Needs WebGPU. Notes are shorter and simpler.</span>
                {gpu && (
                  <span className={`flex items-center gap-1.5 text-[12.5px] ${gpu.ok ? "text-success" : "text-destructive"}`}>
                    {gpu.ok && <Check className="size-3.5" aria-hidden="true" />}
                    {gpu.ok ? "WebGPU available" : gpu.message}
                  </span>
                )}
              </RadioCard>
              <RadioCard value="openai" className={card}>
                <span className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold">OpenAI-compatible API</span>
                  <Dot />
                </span>
                <span className="text-[13px] leading-normal text-subtle">
                  Better notes from a larger model. Your transcript is sent to the endpoint you set.
                </span>
                <span className="text-[12.5px] text-muted-foreground">Needs an API key</span>
              </RadioCard>
            </RadioGroup>

            {s.llm.type === "local" && (
              <fieldset className="m-0 flex flex-col gap-1 rounded-[14px] border border-border p-[18px]">
                <legend className="px-1.5 text-[13px] text-subtle">Model</legend>
                <RadioGroup aria-label="Local notes model" value={s.llm.localModel} onValueChange={(localModel) => setLlm({ localModel })} className="gap-0">
                  {LOCAL_NOTES_MODELS.map((m) => (
                    <Label key={m.id} htmlFor={`local-${m.id}`} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                      <RadioGroupItem id={`local-${m.id}`} value={m.id} className="size-[18px]" />
                      <span className="font-medium">{m.label}</span>
                      <span className="text-[12.5px] font-normal text-muted-foreground">{m.hint}</span>
                    </Label>
                  ))}
                </RadioGroup>
              </fieldset>
            )}

            {s.llm.type === "openai" && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4 rounded-[14px] border border-border p-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="base" className={fieldLabel}>Base URL</Label>
                  <Input id="base" type="url" value={s.llm.openai.baseUrl} onChange={(e) => setApi({ baseUrl: e.target.value })} className={field} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="model" className={fieldLabel}>Model</Label>
                  <Input id="model" type="text" value={s.llm.openai.modelName} onChange={(e) => setApi({ modelName: e.target.value })} className={field} />
                </div>
                <div className="col-span-full flex flex-col gap-1.5">
                  <Label htmlFor="key" className={fieldLabel}>API key</Label>
                  <Input
                    id="key"
                    type="password"
                    autoComplete="off"
                    placeholder="sk-…"
                    value={s.llm.openai.apiToken}
                    onChange={(e) => setApi({ apiToken: e.target.value })}
                    className={`${field} placeholder:text-placeholder`}
                  />
                  <span className="text-[12.5px] text-muted-foreground">Stored in this browser only.</span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="prompt" className={fieldLabel}>Instructions for the notes</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={s.llm.prompt === DEFAULT_NOTES_PROMPT}
                  onClick={() => setLlm({ prompt: DEFAULT_NOTES_PROMPT })}
                >
                  Reset to default
                </Button>
              </div>
              <textarea
                id="prompt"
                rows={10}
                value={s.llm.prompt}
                onChange={(e) => setLlm({ prompt: e.target.value })}
                aria-describedby="prompt-hint"
                className="w-full rounded-[10px] border border-input bg-background px-3 py-2.5 font-mono text-[13px] leading-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
              <span id="prompt-hint" className="text-[12.5px] text-muted-foreground">
                The meeting title, time and transcript are added after these. Leave it empty to use the default.
              </span>
            </div>
          </Section>
        </div>
      </div>

      <div className="sticky bottom-0 border-t border-border bg-panel px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-[880px] justify-end gap-2.5">
          <Button type="button" variant="ghost" onClick={onDone} className="h-11 rounded-[10px] px-[18px] font-medium">Cancel</Button>
          <Button type="button" onClick={save} className="h-11 rounded-[10px] px-5 font-semibold">Save settings</Button>
        </div>
      </div>
    </div>
  );
}
