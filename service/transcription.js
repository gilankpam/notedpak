// Wraps the transcription worker: speech can be sent while the model loads and is processed in order.
export class TranscriptionService {
  constructor() {
    this.worker = null;
    this.loadKey = null;
    this.loadPromise = null;
    this.loading = false;
    this.settleLoad = null; // { resolve, reject }
    this.onProgress = null;
    this.drainWaiters = [];
    this.onSegment = null;
  }

  _initializeWorker() {
    this.worker = new Worker(new URL('../worker/transcription.js', import.meta.url), {
      type: 'module'
    });

    this.worker.onmessage = (event) => {
      const { status, output, speaker_id, voice, next, error, stack, loadId } = event.data;

      switch (status) {
        case 'ready':
          if (loadId !== this.loadId) break; // a superseded load finishing
          this.loading = false;
          this.onProgress?.({ status: 'ready' });
          this.settleLoad?.resolve();
          break;
        case 'update':
          // passed through unchanged: tokens carry their leading spaces; the assembler trims the line
          if (typeof output === 'string' && output !== '') {
            this.onSegment?.({ type: 'chunk', text: output });
          }
          break;
        case 'segment_end':
          this.onSegment?.({ type: 'end', speaker: speaker_id ?? null, voice, next });
          break;
        case 'drained':
          this._resolveDrains();
          break;
        case 'error':
          console.error('Error from worker:', error, stack);
          if (loadId !== undefined) {
            if (loadId === this.loadId) this._failLoad(new Error(error), { status: 'error', error });
          } else {
            this.onSegment?.({ type: 'error', message: `Transcription error: ${error}` });
          }
          break;
        default:
          // progress events from model downloads
          this.onProgress?.(event.data);
      }
    };

    this.worker.onerror = (err) => {
      console.error('Unhandled error in transcription worker:', err);
      if (this.loading) {
        this._failLoad(new Error(err.message || 'Worker error'), { status: 'error', error: err.message });
      } else {
        this.onSegment?.({ type: 'error', message: `Worker error: ${err.message}` });
      }
    };
  }

  // Queued audio stays in the worker so a retry can still process it.
  _failLoad(error, event) {
    this.loading = false;
    this.loadPromise = null;
    this.loadKey = null;
    this.onProgress?.(event);
    this._resolveDrains();
    this.settleLoad?.reject(error);
  }

  _resolveDrains() {
    this.drainWaiters.splice(0).forEach((resolve) => resolve());
  }

  load(modelId, enableDiarization, onProgress) {
    const key = `${modelId}|${!!enableDiarization}`;
    this.onProgress = onProgress ?? null;
    if (this.loadPromise && this.loadKey === key) return this.loadPromise;
    if (this.loadPromise) this.dispose();

    if (!this.worker) this._initializeWorker();
    this.loadKey = key;
    this.loadId = (this.loadId ?? 0) + 1;
    this.loading = true;
    this.loadPromise = new Promise((resolve, reject) => {
      this.settleLoad = { resolve, reject };
    });
    this.worker.postMessage({ type: 'load', data: { modelName: modelId, enableDiarization, loadId: this.loadId } });
    return this.loadPromise;
  }

  send(audio, source = 'other', language = 'auto') {
    this.worker.postMessage({ type: 'generate', data: { audio, language, source } }, [audio.buffer]);
  }

  drain() {
    // nothing will be processed unless a load is in progress or done
    if (!this.worker || !this.loadPromise) return Promise.resolve();
    return new Promise((resolve) => {
      this.drainWaiters.push(resolve);
      this.worker.postMessage({ type: 'drain' });
    });
  }

  dispose() {
    this.worker?.postMessage({ type: 'unload' });
    if (this.loading) this.settleLoad?.reject(new Error('Load cancelled'));
    this.loading = false;
    this.loadPromise = null;
    this.loadKey = null;
    this._resolveDrains();
  }
}
