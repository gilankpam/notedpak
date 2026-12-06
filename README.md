<div align="center">

# 🎙️ Noted Pak

**Your meetings, transcribed and summarized by AI that runs entirely in your browser.**
No account. No upload. No server. Just open the page and hit record.

### [▶ Try it now: gilankpam.github.io/notedpak](https://gilankpam.github.io/notedpak/)

</div>

![Noted Pak review screen: AI-written meeting notes with decisions and action items next to a speaker-labeled transcript](docs/screenshots/review.png)

## Why Noted Pak?

Most AI note-takers join your call as a bot, ship your audio to the cloud and keep it there. Noted Pak works differently: **the speech model and the notes model run on your own GPU, inside the browser tab.** Your audio never leaves your machine.

- 🔒 **Private by design.** Speech-to-text, speaker detection and notes all run locally on WebGPU. Meetings are saved in your browser's storage and nowhere else.
- 🎧 **Records any meeting.** Capture a Meet, Zoom or Teams tab's audio plus your microphone, with no bot joining the call. On phones, it records from the mic.
- 🗣️ **Knows who said what.** Speaker diarization labels each line. Name a speaker once and Noted Pak recognizes their voice in future meetings.
- ✍️ **Notes that are actually useful.** When you stop, a local LLM writes an overview, decisions, action items as a real checklist, and next steps. Edit anything, then copy it as Markdown.
- ✂️ **Clean sentences.** Smart Turn detects when a speaker has really finished, so sentences aren't split mid-thought.
- 🔎 **Searchable, fixable transcripts.** Search across the transcript and click any line to correct it.
- ✈️ **Works offline.** It's an installable PWA. Once the models are downloaded, it works with no internet connection.
- 🌍 **Many languages.** Whisper models support auto-detect or a fixed spoken language.

![Noted Pak ready screen: name the meeting, start recording, and see the speech and notes models](docs/screenshots/ready.png)

## How it works

```
 tab audio + mic ──► VAD (Silero) ──► Smart Turn ──► speech-to-text ──► speaker diarization ──► transcript
                                                     (Moonshine/Whisper)  (pyannote + WeSpeaker)      │
                                                                                                      ▼
                                                                     notes LLM (Qwen3.5 / LFM2.5) ──► notes
```

Everything runs in web workers with [transformers.js](https://github.com/huggingface/transformers.js) on WebGPU, falling back to CPU (WASM) for speech when no GPU adapter is available. Models are downloaded once from Hugging Face and cached by the browser.

### Pick your models

| | Models | Size |
|---|---|---|
| **Speech-to-text** | Moonshine Base (default), Whisper Base, Whisper Small, Distil-Whisper Small/Medium, Whisper Large v3 Turbo | 143 MB – 1.6 GB |
| **Notes** | Qwen3.5 0.8B (default), LFM2.5 1.2B, Qwen3.5 2B | 551 MB – 1.4 GB |

Prefer a bigger model? Point the notes at any **OpenAI-compatible API** in Settings. Only the transcript text is sent, never the audio. You can also edit the prompt the notes are written from.

## Requirements

A desktop Chromium browser (Chrome, Edge, Brave, Arc) with WebGPU gives the full experience, including tab-audio capture. Other browsers and phones can record from the microphone.

## Development

```bash
npm install
npm run dev      # open http://localhost:5173/notedpak/
npm test
npm run build    # static site in dist/
npm run preview  # serve dist/ at http://localhost:4173/notedpak/
```

## Deploy

Pushing to `main` builds the site and deploys it to GitHub Pages via `.github/workflows/deploy.yml`.
