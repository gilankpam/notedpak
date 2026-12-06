# Noted Pak

Meeting transcription and note taking that runs entirely in your browser: speech-to-text and the notes model run on WebGPU in web workers (transformers.js), so audio never leaves your machine.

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
