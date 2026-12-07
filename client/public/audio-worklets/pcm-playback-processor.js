class PcmPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.offset = 0;
    this.playedSamples = 0;
    this.totalSamples = 0;
    this.inputRate = 24000;
    this.resamplePos = 0;
    this.activeTurnId = null;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === 'start') {
        this.queue = [];
        this.offset = 0;
        this.playedSamples = 0;
        this.totalSamples = 0;
        this.resamplePos = 0;
        this.inputRate = msg.sampleRate || 24000;
        this.activeTurnId = msg.turnId || null;
      } else if (msg.type === 'chunk') {
        const int16 = new Int16Array(msg.pcm);
        const float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
          float32[i] = int16[i] / 32768;
        }
        this.queue.push(float32);
        this.totalSamples += float32.length;
      } else if (msg.type === 'clear') {
        const playedMs = Math.round((this.playedSamples / this.inputRate) * 1000);
        const totalScheduledMs = Math.round((this.totalSamples / this.inputRate) * 1000);
        this.queue = [];
        this.offset = 0;
        this.resamplePos = 0;
        this.port.postMessage({
          type: 'cleared',
          turnId: this.activeTurnId,
          playedMs,
          totalScheduledMs,
        });
        this.activeTurnId = null;
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0]?.[0];
    if (!output) return true;

    const step = this.inputRate / sampleRate;
    for (let i = 0; i < output.length; i++) {
      if (this.queue.length === 0) {
        output[i] = 0;
        continue;
      }
      const current = this.queue[0];
      const idx = Math.floor(this.resamplePos);
      if (idx >= current.length) {
        this.queue.shift();
        this.resamplePos -= current.length;
        i--;
        continue;
      }
      output[i] = current[idx];
      this.resamplePos += step;
      this.playedSamples += step;
    }
    return true;
  }
}

registerProcessor('pcm-playback-processor', PcmPlaybackProcessor);
