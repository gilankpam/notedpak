import { MicVAD } from "@ricky0123/vad-web";

export class AudioService {
  constructor() {
    this.mediaStream = null;
    this.userMicStream = null;
    this.vads = [];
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

  newVAD(stream, onSpeechEnd) {
    return MicVAD.new({
      model: "v6",
      // keep the stream alive across pause (defaults stop tracks and re-request mic only)
      getStream: async () => stream,
      pauseStream: async () => {},
      resumeStream: async () => stream,
      // start inside MicVAD.new so start-up failures (worklet load) reject here, not unhandled
      startOnLoad: true,
      audioContext: this.audioContext,
      // pinned to installed versions; bump together with vad-web
      baseAssetPath: "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/",
      onnxWASMBasePath: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/",
      positiveSpeechThreshold: 0.7,
      negativeSpeechThreshold: 0.55,
      // v6 frames are 32 ms: 9 / 3 / 6 frames
      minSpeechMs: 288,
      preSpeechPadMs: 96,
      redemptionMs: 192,
      submitUserSpeechOnPause: true, // pause/stop hand over the speech in progress instead of dropping it
      onSpeechEnd,
    });
  }

  destroyVADs() {
    this.vads.forEach((v) => v.destroy());
    this.vads = [];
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

  // resolves after any speech in progress has reached onSpeechEnd
  pauseVAD() {
    return Promise.all(this.vads.map((v) => v.pause()));
  }

  resumeVAD() {
    this.vads.forEach((v) => v.start());
  }
}
