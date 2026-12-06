import { MicVAD } from "@ricky0123/vad-web";
import { createTurnBuffer } from "../lib/turns.js";

export class AudioService {
  constructor() {
    this.mediaStream = null;
    this.userMicStream = null;
    this.vads = [];
    this.turns = [];
    this.turnWorker = null;
    this.onCaptureEnded = null;
  }

  get micOnly() {
    return !navigator.mediaDevices?.getDisplayMedia;
  }

  async setupVAD(onSpeechEnd) {
    try {
      this.destroyVADs();

      const audioContext = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 16000,
      });
      // stopAllStreams closes it; vad-web only closes contexts it created itself
      this.audioContext = audioContext;

      const micStream = await this.getMicStream();
      let tabStream = null;

      if (!this.micOnly) {
        const mediaStream = await this.getScreenStream();
        if (mediaStream.getAudioTracks().length === 0) {
          this.stopAllStreams();
          return 'no-tab-audio';
        }
        this.watchCaptureEnded(mediaStream);
        tabStream = new MediaStream(mediaStream.getAudioTracks());
      }

      // pushed before the next one is created so the catch below cleans up a half-started pair
      this.vads.push(await this.newVAD(micStream, (pcm) => onSpeechEnd(pcm, "mic")));
      if (tabStream) this.vads.push(await this.newVAD(tabStream, (pcm) => onSpeechEnd(pcm, "tab")));

      return 'ok';
    } catch (error) {
      // also covers the user cancelling the picker; don't leave the mic or context open
      this.stopAllStreams();
      if (error.name === "NotAllowedError") {
        console.info('Screen share or mic is not allowed');
        return 'denied';
      }
      throw error;
    }
  }

  // resolves true when Smart Turn thinks the speaker finished; on failure or while the model
  // downloads (timeout), true: send on the VAD pause as before
  checkTurn(pcm) {
    this.turnWorker ??= new Worker(new URL("../worker/smart-turn.js", import.meta.url), { type: "module" });
    return new Promise((resolve) => {
      setTimeout(() => resolve(true), 1500);
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => {
        if (data.error) console.warn("Smart Turn unavailable, sending on VAD pauses:", data.error);
        resolve(data.complete ?? true);
      };
      this.turnWorker.postMessage(pcm, [port2]);
    });
  }

  newVAD(stream, onSpeechEnd) {
    const turn = createTurnBuffer({ check: (pcm) => this.checkTurn(pcm), send: onSpeechEnd });
    this.turns.push(turn);
    return MicVAD.new({
      model: "v6",
      // keep the stream alive across pause (defaults stop tracks and re-request mic only)
      getStream: async () => stream,
      pauseStream: async () => {},
      resumeStream: async () => stream,
      // start inside MicVAD.new so start-up failures (worklet load) reject here, not unhandled
      startOnLoad: true,
      audioContext: this.audioContext,
      // same-origin copies made by vite.config.js, so recording works offline
      baseAssetPath: `${import.meta.env.BASE_URL}vad/`,
      onnxWASMBasePath: `${import.meta.env.BASE_URL}vad/`,
      positiveSpeechThreshold: 0.7,
      negativeSpeechThreshold: 0.55,
      // v6 frames are 32 ms: 9 / 3 / 4 frames
      minSpeechMs: 288,
      preSpeechPadMs: 96,
      redemptionMs: 128,
      submitUserSpeechOnPause: true, // pause/stop hand over the speech in progress instead of dropping it
      onSpeechRealStart: turn.speechStart,
      onSpeechEnd: turn.speechEnd,
    });
  }

  destroyVADs() {
    this.vads.forEach((v) => v.destroy());
    this.vads = [];
    this.turns.forEach((t) => t.flush());
    this.turns = [];
  }

  // "Stop sharing" ends the display tracks; our own track.stop() does not fire 'ended'.
  watchCaptureEnded(stream) {
    let fired = false;
    const onEnded = () => {
      if (fired) return;
      fired = true;
      this.onCaptureEnded?.();
    };
    stream.getTracks().forEach(track => track.addEventListener('ended', onEnded));
  }

  async getScreenStream() {
    this.mediaStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { sampleRate: 16000, channelCount: 1 }
    });
    return this.mediaStream;
  }

  async getMicStream() {
    this.userMicStream = await navigator.mediaDevices.getUserMedia({
      audio: { sampleRate: 16000, channelCount: 1 },
      video: false
    });
    return this.userMicStream;
  }

  stopAllStreams() {
    [this.mediaStream, this.userMicStream].forEach(stream => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    });

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }

    this.destroyVADs();

    this.mediaStream = null;
    this.userMicStream = null;
    this.audioContext = null;
  }

  toggleMic(enabled) {
    if (this.userMicStream) {
      this.userMicStream.getAudioTracks().forEach(track => {
        track.enabled = enabled;
      });
    }
    return enabled;
  }

  // resolves after any speech in progress, including a held turn, has been sent
  pauseVAD() {
    return Promise.all(this.vads.map((v) => v.pause())).then(() => this.turns.forEach((t) => t.flush()));
  }

  resumeVAD() {
    this.vads.forEach((v) => v.start());
  }
}
