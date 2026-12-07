import WebSocket from 'ws';

export interface TtsCallbacks {
  onAudioStart: (sampleRate: number) => void;
  onAudioDelta: (base64Pcm: string) => void;
  onAudioDone: () => void;
  onError: (message: string, retryable: boolean) => void;
}

export class MistralRealtimeTtsSession {
  private ws: WebSocket | null = null;
  private model: string;
  private voice: string;
  private sampleRate = 24000;
  private ready = false;
  private closed = false;
  private startedTurn = false;
  private pendingTexts: string[] = [];
  private shouldFlushAfterDrain = false;

  constructor(
    private readonly apiKey: string,
    private readonly callbacks: TtsCallbacks,
    options?: { model?: string; voice?: string }
  ) {
    this.model = options?.model || process.env.MISTRAL_TTS_MODEL || 'voxtral-mini-tts-3-0';
    const rawVoice = options?.voice || process.env.MISTRAL_TTS_VOICE || 'voice_590';
    this.voice = rawVoice === 'gb_jane_neutral' ? 'voice_590' : rawVoice;
  }

  async open(): Promise<void> {
    if (this.closed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) return;

    const url = `wss://api.mistral.ai/v1/audio/speech/realtime?model=${encodeURIComponent(this.model)}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
      });
      this.ws = ws;
      let settled = false;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out connecting to Voxtral TTS realtime WebSocket'));
        }
      }, 12000);

      ws.on('message', (raw) => {
        if (this.closed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type as string | undefined;
        if (type === 'session.created') {
          const session = msg.session as { sample_rate?: number } | undefined;
          if (typeof session?.sample_rate === 'number') {
            this.sampleRate = session.sample_rate;
          }
          ws.send(
            JSON.stringify({
              type: 'session.update',
              session: {
                voice: this.voice,
                response_format: 'pcm',
                streaming_mode: 'responsive',
              },
            })
          );
          return;
        }

        if (type === 'session.updated') {
          const session = msg.session as { sample_rate?: number } | undefined;
          if (typeof session?.sample_rate === 'number') {
            this.sampleRate = session.sample_rate;
          }
          this.ready = true;
          this.flushPendingQueue();
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve();
          }
          return;
        }

        if (type === 'speech.audio.delta') {
          const rawB64 = (msg.audio_data ?? msg.audio) as string | undefined;
          if (rawB64) {
            if (!this.startedTurn) {
              this.startedTurn = true;
              this.callbacks.onAudioStart(this.sampleRate);
            }
            // Voxtral TTS 3 `response_format: "pcm"` streams 24kHz IEEE-754 float32 little-endian;
            // convert to pcm_s16le so the browser AudioWorklet plays crisp audio at half the bandwidth.
            const f32Buf = Buffer.from(rawB64, 'base64');
            const numSamples = Math.floor(f32Buf.length / 4);
            const i16Buf = Buffer.allocUnsafe(numSamples * 2);
            for (let i = 0; i < numSamples; i++) {
              const s = Math.max(-1, Math.min(1, f32Buf.readFloatLE(i * 4)));
              i16Buf.writeInt16LE(s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), i * 2);
            }
            this.callbacks.onAudioDelta(i16Buf.toString('base64'));
          }
          return;
        }

        if (type === 'speech.audio.done') {
          this.startedTurn = false;
          this.callbacks.onAudioDone();
          return;
        }

        if (type === 'error') {
          const errObj = msg.error as { message?: string } | undefined;
          const message = errObj?.message || 'Voxtral TTS realtime error';
          this.callbacks.onError(message, true);
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(new Error(message));
          }
        }
      });

      ws.on('error', (err) => {
        if (!this.closed) {
          this.callbacks.onError(err.message, true);
        }
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      });

      ws.on('close', () => {
        this.ready = false;
        this.ws = null;
      });
    });
  }

  private flushPendingQueue() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.ready) return;
    while (this.pendingTexts.length > 0) {
      const text = this.pendingTexts.shift()!;
      this.ws.send(JSON.stringify({ type: 'input_text.append', text }));
    }
    if (this.shouldFlushAfterDrain) {
      this.shouldFlushAfterDrain = false;
      this.ws.send(JSON.stringify({ type: 'input_text.flush' }));
    }
  }

  appendText(text: string) {
    if (this.closed || !text) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) {
      this.ws.send(JSON.stringify({ type: 'input_text.append', text }));
    } else {
      this.pendingTexts.push(text);
    }
  }

  flush() {
    if (this.closed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) {
      this.ws.send(JSON.stringify({ type: 'input_text.flush' }));
    } else {
      this.shouldFlushAfterDrain = true;
    }
  }

  async abortAndClose(): Promise<void> {
    this.closed = true;
    this.ready = false;
    this.pendingTexts = [];
    this.shouldFlushAfterDrain = false;
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'input_text.end' }));
        }
        this.ws.close(1000, 'barge-in');
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}
