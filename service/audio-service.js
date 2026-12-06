import { MicVAD } from "@ricky0123/vad-web";

export class AudioService {
  constructor() {
    this.mediaStream = null;
    this.userMicStream = null;
    this.combinedAudioStream = null;
    this.screenAudioSourceNode = null;
    this.micAudioSourceNode = null;
    this.mixedStreamDestinationNode = null;
    this.vad = null;
    this.onCaptureEnded = null;
  }

  get micOnly() {
    return !navigator.mediaDevices?.getDisplayMedia;
  }

  async setupVAD(onSpeechStart, onSpeechEnd) {
    try {
      if (this.vad) {
        this.vad.destroy();
        this.vad = null;
      }

      const audioContext = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 16000,
      });
      // stopAllStreams closes it; vad-web only closes contexts it created itself
      this.audioContext = audioContext;

      let stream = await this.getMicStream();

      if (!this.micOnly) {
        const mediaStream = await this.getScreenStream();
        if (mediaStream.getAudioTracks().length === 0) {
          this.stopAllStreams();
          return 'no-tab-audio';
        }
        this.watchCaptureEnded(mediaStream);
        stream = this.createMixedStream(audioContext, mediaStream, stream);
      }

      this.vad = await MicVAD.new({
        // keep the mixed mic+screen stream alive across pause (defaults stop tracks and re-request mic only)
        getStream: async () => stream,
        pauseStream: async () => {},
        resumeStream: async () => stream,
        // start inside MicVAD.new so start-up failures (no screen audio, worklet load) reject here, not unhandled
        startOnLoad: true,
        audioContext,
        // pinned to installed versions; bump together with vad-web
        baseAssetPath: "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/",
        onnxWASMBasePath: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/",
        positiveSpeechThreshold: 0.7,
        negativeSpeechThreshold: 0.7 - 0.15,
        // legacy model frames are 96 ms: 3 / 1 / 2 frames as before
        minSpeechMs: 288,
        preSpeechPadMs: 96,
        redemptionMs: 192,
        submitUserSpeechOnPause: true, // pause/stop hand over the speech in progress instead of dropping it
        onSpeechStart,
        onSpeechEnd
      });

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

  createMixedStream(audioCtx, screenStream, micStream) {
    try {
      this.screenAudioSourceNode = audioCtx.createMediaStreamSource(screenStream);
      this.micAudioSourceNode = audioCtx.createMediaStreamSource(micStream);
      this.mixedStreamDestinationNode = audioCtx.createMediaStreamDestination();

      this.screenAudioSourceNode.connect(this.mixedStreamDestinationNode);
      this.micAudioSourceNode.connect(this.mixedStreamDestinationNode);

      this.combinedAudioStream = this.mixedStreamDestinationNode.stream;
      return this.combinedAudioStream;
    } catch (error) {
      console.error("Error creating mixed stream:", error);
      return null;
    }
  }

  stopAllStreams() {
    [this.mediaStream, this.userMicStream, this.combinedAudioStream].forEach(stream => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    });

    [this.screenAudioSourceNode, this.micAudioSourceNode].forEach(node => {
      if (node) node.disconnect();
    });

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }

    if (this.vad) {
      this.vad.destroy();
      this.vad = null;
    }

    this.mediaStream = null;
    this.userMicStream = null;
    this.combinedAudioStream = null;
    this.audioContext = null;
    this.screenAudioSourceNode = null;
    this.micAudioSourceNode = null;
    this.mixedStreamDestinationNode = null;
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
    return this.vad?.pause();
  }

  resumeVAD() {
    if (this.vad) this.vad.start();
  }
}
