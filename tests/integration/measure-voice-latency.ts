import 'dotenv/config';
import WebSocket from 'ws';

/**
 * Benchmarks end-of-speech -> first TTS audio latency across real Mistral STT + LLM + TTS
 * by synthesizing test user utterances with Voxtral TTS 3, resampling/streaming 16kHz PCM16
 * frames into our local /ws/voice server, and measuring the server's LatencyMetrics events.
 */
async function synthesizePromptPcm16k(apiKey: string, text: string): Promise<Buffer> {
  const model = process.env.MISTRAL_TTS_MODEL || 'voxtral-mini-tts-3-0';
  const rawVoice = process.env.MISTRAL_TTS_VOICE || 'voice_590';
  const voice = rawVoice === 'gb_jane_neutral' ? 'voice_590' : rawVoice;
  const ws = new WebSocket(
    `wss://api.mistral.ai/v1/audio/speech/realtime?model=${encodeURIComponent(model)}`,
    { headers: { Authorization: `Bearer ${apiKey}` } }
  );

  const chunks: Buffer[] = [];
  let sampleRate = 24000;

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TTS synth timeout')), 15000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        session?: { sample_rate?: number };
        audio?: string;
        audio_data?: string;
        error?: { message?: string };
      };
      if (msg.type === 'session.created') {
        if (msg.session?.sample_rate) sampleRate = msg.session.sample_rate;
        ws.send(
          JSON.stringify({
            type: 'session.update',
            session: { voice, response_format: 'pcm', streaming_mode: 'responsive' },
          })
        );
      } else if (msg.type === 'session.updated') {
        ws.send(JSON.stringify({ type: 'input_text.append', text }));
        ws.send(JSON.stringify({ type: 'input_text.flush' }));
      } else if (msg.type === 'speech.audio.delta' && (msg.audio_data || msg.audio)) {
        chunks.push(Buffer.from((msg.audio_data || msg.audio)!, 'base64'));
      } else if (msg.type === 'speech.audio.done') {
        clearTimeout(timer);
        ws.close();
        resolve();
      } else if (msg.type === 'error') {
        clearTimeout(timer);
        reject(new Error(msg.error?.message || 'TTS error'));
      }
    });
    ws.on('error', reject);
  });

  const f32 = Buffer.concat(chunks);
  // Voxtral TTS 3 `response_format: "pcm"` outputs 24kHz float32 LE; resample to 16kHz int16 LE
  const inSamples = Math.floor(f32.length / 4);
  const ratio = sampleRate / 16000;
  const outSamples = Math.floor(inSamples / ratio);
  const out = Buffer.alloc(outSamples * 2);
  for (let i = 0; i < outSamples; i++) {
    const srcIdx = Math.min(inSamples - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, f32.readFloatLE(srcIdx * 4)));
    out.writeInt16LE(s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), i * 2);
  }
  return out;
}

async function main() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    console.error('Missing MISTRAL_API_KEY in .env');
    process.exit(1);
  }

  const wsUrl = process.env.WS_BENCH_URL || 'ws://localhost:3001/ws/voice';
  const prompts = [
    'Hi, I am looking for a family SUV under twenty thousand pounds.',
    'Can you show me automatic hybrids with low mileage?',
    'Show me the second one in more detail please.',
    'Compare the first one with this car.',
    'Actually go back and shortlist the Nissan Qashqai.',
  ];

  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.on('open', () => resolve());
    ws.on('error', reject);
  });

  // Wait for session_ready
  await new Promise<void>((resolve) => {
    ws.once('message', () => resolve());
  });

  ws.send(JSON.stringify({ type: 'voice_start' }));

  const measurements: Array<{ prompt: string; endToFirstAudioMs: number; totalTurnMs: number }> = [];

  for (const prompt of prompts) {
    console.log(`\nSynthesizing test speech: "${prompt}"`);
    const pcm16k = await synthesizePromptPcm16k(apiKey, prompt);
    console.log(`  Synthesized PCM16k bytes: ${pcm16k.length} (~${Math.round((pcm16k.length / 32000) * 1000)} ms)`);

    const metricPromise = new Promise<{
      endToFirstAudioMs: number;
      sttMs: number;
      llmMs: number;
      ttsMs: number;
      totalTurnMs: number;
    }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Turn latency timeout')), 25000);
      const handler = (raw: WebSocket.RawData) => {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          metrics?: {
            speechEndMs?: number;
            sttFinalMs?: number;
            llmFirstTokenMs?: number;
            ttsFirstAudioMs?: number;
            endToFirstAudioMs?: number;
            totalTurnMs?: number;
          };
          message?: unknown;
          delta?: string;
          status?: string;
        };
        if (msg.type !== 'tts_audio_chunk') {
          console.log('  [WS]', msg.type, msg.status ?? '', msg.delta ?? '', typeof msg.message === 'string' ? msg.message : '');
        }
        if (msg.type === 'metrics' && msg.metrics?.endToFirstAudioMs !== undefined) {
          clearTimeout(timeout);
          ws.off('message', handler);
          const m = msg.metrics;
          resolve({
            endToFirstAudioMs: m.endToFirstAudioMs!,
            sttMs: (m.sttFinalMs ?? 0) - (m.speechEndMs ?? 0),
            llmMs: (m.llmFirstTokenMs ?? 0) - (m.sttFinalMs ?? 0),
            ttsMs: (m.ttsFirstAudioMs ?? 0) - (m.llmFirstTokenMs ?? 0),
            totalTurnMs: m.totalTurnMs ?? m.endToFirstAudioMs!,
          });
        } else if (msg.type === 'error') {
          clearTimeout(timeout);
          ws.off('message', handler);
          reject(new Error(msg.message || 'WS error'));
        }
      };
      ws.on('message', handler);
    });

    // Stream 80ms chunks (2560 bytes = 1280 samples @ 16kHz)
    const frameBytes = 2560;
    for (let offset = 0; offset < pcm16k.length; offset += frameBytes) {
      const slice = pcm16k.subarray(offset, offset + frameBytes);
      ws.send(JSON.stringify({ type: 'audio_chunk', audio: slice.toString('base64') }));
      await new Promise((r) => setTimeout(r, 40));
    }
    ws.send(JSON.stringify({ type: 'speech_end', clientTs: Date.now() }));

    const m = await metricPromise;
    console.log(
      `  Measured end-of-speech -> first audio: ${m.endToFirstAudioMs} ms (STT=${m.sttMs}ms, LLM_TTFT=${m.llmMs}ms, TTS=${m.ttsMs}ms)`
    );
    measurements.push({ prompt, ...m });
    await new Promise((r) => setTimeout(r, 500));
  }

  ws.send(JSON.stringify({ type: 'voice_stop' }));
  ws.close();

  const sorted = measurements.map((m) => m.endToFirstAudioMs).sort((a, b) => a - b);
  const p50 = sorted[Math.floor(sorted.length * 0.5)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  console.log('\n=== Latency Summary ===');
  console.log({ count: sorted.length, p50, p95, values: sorted });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
