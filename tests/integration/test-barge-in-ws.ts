import 'dotenv/config';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

async function main() {
  const wsUrl = process.env.WS_BENCH_URL || 'ws://localhost:3001/ws/voice';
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

  // Wait until listening
  await new Promise<void>((resolve) => {
    const h = (raw: WebSocket.RawData) => {
      const m = JSON.parse(raw.toString()) as { type: string; status?: string };
      if (m.type === 'status' && m.status === 'listening') {
        ws.off('message', h);
        resolve();
      }
    };
    ws.on('message', h);
  });

  // Synthesize or send a spoken turn by asking a multi-part question via STT audio
  // Or trigger voice TTS + barge-in directly after streaming audio:
  const { default: WS } = await import('ws');
  const ttsWs = new WS(
    `wss://api.mistral.ai/v1/audio/speech/realtime?model=${process.env.MISTRAL_TTS_MODEL || 'voxtral-mini-tts-3-0'}`,
    { headers: { Authorization: `Bearer ${process.env.MISTRAL_API_KEY}` } }
  );
  const f32Chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    ttsWs.on('message', (raw) => {
      const m = JSON.parse(raw.toString()) as { type: string; audio_data?: string; error?: { message?: string } };
      if (m.type === 'session.created') {
        ttsWs.send(JSON.stringify({ type: 'session.update', session: { voice: 'voice_590', response_format: 'pcm', streaming_mode: 'responsive' } }));
      } else if (m.type === 'session.updated') {
        ttsWs.send(JSON.stringify({ type: 'input_text.append', text: 'Tell me about your best family SUVs under twenty five thousand pounds.' }));
        ttsWs.send(JSON.stringify({ type: 'input_text.flush' }));
      } else if (m.type === 'speech.audio.delta' && m.audio_data) {
        f32Chunks.push(Buffer.from(m.audio_data, 'base64'));
      } else if (m.type === 'speech.audio.done') {
        ttsWs.close();
        resolve();
      } else if (m.type === 'error') {
        reject(new Error(m.error?.message || 'TTS synth error'));
      }
    });
  });

  const f32 = Buffer.concat(f32Chunks);
  const inS = Math.floor(f32.length / 4);
  const ratio = 24000 / 16000;
  const outS = Math.floor(inS / ratio);
  const pcm16k = Buffer.alloc(outS * 2);
  for (let i = 0; i < outS; i++) {
    const s = Math.max(-1, Math.min(1, f32.readFloatLE(Math.min(inS - 1, Math.floor(i * ratio)) * 4)));
    pcm16k.writeInt16LE(s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), i * 2);
  }

  for (let o = 0; o < pcm16k.length; o += 2560) {
    ws.send(JSON.stringify({ type: 'audio_chunk', audio: pcm16k.subarray(o, o + 2560).toString('base64') }));
    await new Promise((r) => setTimeout(r, 30));
  }
  ws.send(JSON.stringify({ type: 'speech_end', clientTs: Date.now() }));

  // Wait for tts_audio_chunk to arrive, then fire barge_in immediately
  const bargeResult = await new Promise<{ stopLatencyMs: number; heardText: string }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Barge-in test timeout')), 20000);
    let bargeSentAt = 0;
    let gotStop = false;
    let heardText = '';

    const handler = (raw: WebSocket.RawData) => {
      const m = JSON.parse(raw.toString()) as { type: string; heardText?: string };
      if (m.type === 'tts_audio_chunk' && !bargeSentAt) {
        bargeSentAt = Date.now();
        ws.send(JSON.stringify({ type: 'barge_in', playedMs: 420, totalScheduledMs: 3200 }));
      } else if (m.type === 'tts_stop' && bargeSentAt) {
        gotStop = true;
        if (heardText !== undefined && gotStop) {
          // wait for transcript_truncated too
        }
      } else if (m.type === 'transcript_truncated' && bargeSentAt) {
        heardText = m.heardText ?? '';
        clearTimeout(timer);
        ws.off('message', handler);
        resolve({ stopLatencyMs: Date.now() - bargeSentAt, heardText });
      }
    };
    ws.on('message', handler);
  });

  console.log('Barge-in verified:', bargeResult);
  assert.ok(bargeResult.stopLatencyMs < 500, `Expected < 500ms barge-in stop, got ${bargeResult.stopLatencyMs}ms`);

  // Verify subsequent turn still works cleanly after interruption
  const followUp = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Follow-up turn timeout')), 15000);
    const handler = (raw: WebSocket.RawData) => {
      const m = JSON.parse(raw.toString()) as { type: string; message?: { role: string; text: string } };
      if (m.type === 'transcript_final' && m.message?.role === 'assistant') {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(m.message.text);
      }
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ type: 'text_turn', text: 'Just show me the cheapest one in detail.' }));
  });

  console.log('Follow-up after barge-in reply:', followUp);
  assert.ok(followUp.length > 0);

  ws.send(JSON.stringify({ type: 'voice_stop' }));
  ws.close();
  console.log('WebSocket barge-in + recovery test PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
