class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.buffer = [];
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    // Simple linear downsampling from AudioContext sampleRate to 16kHz
    const ratio = sampleRate / this.targetRate;
    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      sumSq += channel[i] * channel[i];
    }
    const rms = Math.sqrt(sumSq / channel.length);

    for (let outIdx = 0; outIdx * ratio < channel.length; outIdx++) {
      const srcIdx = Math.min(channel.length - 1, Math.floor(outIdx * ratio));
      const sample = Math.max(-1, Math.min(1, channel[srcIdx]));
      this.buffer.push(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
    }

    // Emit ~80ms frames (1280 samples @ 16kHz)
    while (this.buffer.length >= 1280) {
      const frame = new Int16Array(this.buffer.splice(0, 1280));
      this.port.postMessage({ type: 'audio', pcm: frame.buffer, rms }, [frame.buffer]);
    }
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
