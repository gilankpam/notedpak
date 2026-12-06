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
      const { status, output, speaker_id, error, stack } = event.data;

      switch (status) {
        case 'ready':
          this.loading = false;
          this.onProgress?.({ status: 'ready' });
          this.settleLoad?.resolve();
          break;
        case 'update':
          if (typeof output === 'string' && output.trim() !== '') {
            this.onSegment?.({ type: 'chunk', text: output.trim(), speaker: speaker_id });
          }
          break;
        case 'segment_end':
          this.onSegment?.({ type: 'end' });
          break;
        case 'drained':
          this._resolveDrains();
          break;
        case 'error':
          console.error('Error from worker:', error, stack);
          if (this.loading) {
            this._failLoad(new Error(error), { status: 'error', error });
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
    this.loading = true;
    this.loadPromise = new Promise((resolve, reject) => {
      this.settleLoad = { resolve, reject };
    });
    this.worker.postMessage({ type: 'load', data: { modelName: modelId, enableDiarization } });
    return this.loadPromise;
  }

  send(audio) {
    this.worker.postMessage({ type: 'generate', data: { audio, language: 'en' } }, [audio.buffer]);
  }

  drain() {
    if (!this.worker) return Promise.resolve();
    return new Promise((resolve) => {
      this.drainWaiters.push(resolve);
      this.worker.postMessage({ type: 'drain' });
    });
  }

  dispose() {
    this.worker?.postMessage({ type: 'unload' });
    this.loading = false;
    this.loadPromise = null;
    this.loadKey = null;
    this._resolveDrains();
  }
}
