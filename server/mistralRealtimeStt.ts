import WebSocket from 'ws';

export interface SttCallbacks {
  onDelta: (text: string) => void;
  onDone: (fullText: string) => void;
  onError: (message: string, retryable: boolean) => void;
}

const UK_CAR_CONTEXT_BIAS = [
  'Qashqai',
  'Vauxhall',
  'Mokka',
  'Corsa',
  'Volkswagen',
  'Tiguan',
  'Touran',
  'Peugeot',
  'Hyundai',
  'Tucson',
  'Kona',
  'Sportage',
  'Niro',
  'Sorento',
  'Skoda',
  'Octavia',
  'Evoque',
  'Dacia',
  'Duster',
  'Renault',
  'Clio',
  'Yaris',
  'Corolla',
  'RAV4',
  'MG4',
  'Fiesta',
  'Puma',
];

export class MistralRealtimeSttSession {
  private ws: WebSocket | null = null;
  private ready = false;
  private connectPromise: Promise<void> | null = null;
  private pendingChunks: Buffer[] = [];
  private hasSentAudioSinceFlush = false;
  private model: string;
  private closed = false;
  private accumulated = '';

  constructor(
    private readonly apiKey: string,
    private readonly callbacks: SttCallbacks,
    model?: string
  ) {
    this.model = model || process.env.MISTRAL_STT_MODEL || 'voxtral-mini-transcribe-realtime-3';
  }

  async connect(sampleRate = 16000): Promise<void> {
    if (this.closed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) return;
    if (this.connectPromise) {
      await this.connectPromise;
      return;
    }

    const url = `wss://api.mistral.ai/v1/audio/transcriptions/realtime?model=${encodeURIComponent(this.model)}`;

    this.connectPromise = new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
      });
      this.ws = ws;
      this.accumulated = '';
      this.hasSentAudioSinceFlush = false;
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out connecting to Voxtral STT realtime WebSocket'));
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
          ws.send(
            JSON.stringify({
              type: 'session.update',
              session: {
                audio_format: { encoding: 'pcm_s16le', sample_rate: sampleRate },
                target_streaming_delay_ms: 240,
                language: 'en',
                context_bias: UK_CAR_CONTEXT_BIAS,
              },
            })
          );
          return;
        }

        if (type === 'session.updated') {
          this.ready = true;
          while (this.pendingChunks.length > 0 && ws.readyState === WebSocket.OPEN) {
            const chunk = this.pendingChunks.shift()!;
            ws.send(
              JSON.stringify({
                type: 'input_audio.append',
                audio: chunk.toString('base64'),
              })
            );
            this.hasSentAudioSinceFlush = true;
          }
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
          return;
        }

        if (type === 'transcription.text.delta') {
          const delta = (msg.text as string) ?? '';
          if (delta) {
            this.accumulated += delta;
            this.callbacks.onDelta(delta);
          }
          return;
        }

        if (type === 'transcription.done') {
          const text = ((msg.text as string) ?? this.accumulated).trim();
          this.accumulated = '';
          this.callbacks.onDone(text);
          return;
        }

        if (type === 'error') {
          const errObj = msg.error as { message?: string } | undefined;
          const message = errObj?.message || 'Realtime transcription error';
          this.callbacks.onError(message, true);
          if (!settled) {
            settled = true;
            clearTimeout(timer);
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
          clearTimeout(timer);
          reject(err);
        }
      });

      ws.on('close', () => {
        this.ready = false;
        this.ws = null;
      });
    });

    try {
      await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  async appendAudioBase64(base64Pcm: string): Promise<void> {
    if (this.closed) return;
    const bytes = Buffer.from(base64Pcm, 'base64');
    if (bytes.length === 0) return;

    if (this.connectPromise) {
      this.pendingChunks.push(bytes);
      return;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.ready) {
      this.pendingChunks.push(bytes);
      await this.connect(16000);
      return;
    }
    this.ws.send(JSON.stringify({ type: 'input_audio.append', audio: base64Pcm }));
    this.hasSentAudioSinceFlush = true;
  }

  async flushTurn(): Promise<void> {
    if (this.closed) return;
    if (this.connectPromise) {
      await this.connectPromise;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.ready || !this.hasSentAudioSinceFlush) {
      return;
    }
    this.hasSentAudioSinceFlush = false;
    this.ws.send(JSON.stringify({ type: 'input_audio.flush' }));
  }

  resetAccumulated() {
    this.accumulated = '';
  }

  async close(): Promise<void> {
    this.closed = true;
    this.ready = false;
    this.pendingChunks = [];
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'input_audio.end' }));
        }
        this.ws.close(1000, 'closed');
      } catch {
        // ignore close race
      }
      this.ws = null;
    }
  }
}
