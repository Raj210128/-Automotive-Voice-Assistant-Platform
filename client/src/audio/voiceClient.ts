import type { AgentStatus, ClientWsMessage, ServerWsMessage } from '@shared/schemas';

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export interface VoiceClientCallbacks {
  onServerMessage: (msg: ServerWsMessage) => void;
  onConnectionChange: (connected: boolean, reconnecting?: boolean) => void;
  onMicStateChange: (active: boolean, error?: string) => void;
  onAudioLevel?: (rms: number) => void;
}

export class VoiceWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private disposed = false;

  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private playbackNode: AudioWorkletNode | null = null;

  private micActive = false;
  private currentStatus: AgentStatus = 'idle';
  private activeTurnId: string | null = null;
  private ttsEndAtMs = 0;

  // VAD & echo-safe barge-in state
  private noiseFloor = 0.008;
  private calibFrames = 0;
  private speechFrames = 0;
  private silenceFrames = 0;
  private inUtterance = false;
  private bargeInFrames = 0;
  private pendingClearResolve: ((res: { playedMs: number; totalScheduledMs: number }) => void) | null =
    null;

  constructor(private readonly callbacks: VoiceClientCallbacks) {}

  connect() {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/voice`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange(true, false);
      if (this.micActive) {
        this.send({ type: 'voice_start' });
      }
    };

    ws.onmessage = (event) => {
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(event.data as string) as ServerWsMessage;
      } catch {
        return;
      }

      if (msg.type === 'status') {
        this.currentStatus = msg.status;
      } else if (msg.type === 'tts_audio_start') {
        this.activeTurnId = msg.turnId;
        this.playbackNode?.port.postMessage({
          type: 'start',
          turnId: msg.turnId,
          sampleRate: msg.sampleRate,
        });
      } else if (msg.type === 'tts_audio_chunk') {
        const pcm = base64ToArrayBuffer(msg.audio);
        this.playbackNode?.port.postMessage({ type: 'chunk', pcm }, [pcm]);
      } else if (msg.type === 'tts_audio_end') {
        this.ttsEndAtMs = Date.now();
        this.send({ type: 'playback_done', turnId: msg.turnId });
      } else if (msg.type === 'tts_stop') {
        this.ttsEndAtMs = Date.now();
        this.playbackNode?.port.postMessage({ type: 'clear' });
      }

      this.callbacks.onServerMessage(msg);
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.disposed) return;
      this.callbacks.onConnectionChange(false, true);
      const delay = Math.min(8000, 750 * Math.pow(2, this.reconnectAttempts));
      this.reconnectAttempts++;
      this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  send(msg: ClientWsMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private async ensureAudioGraph() {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
      await this.audioCtx.audioWorklet.addModule('/audio-worklets/pcm-capture-processor.js');
      await this.audioCtx.audioWorklet.addModule('/audio-worklets/pcm-playback-processor.js');

      this.playbackNode = new AudioWorkletNode(this.audioCtx, 'pcm-playback-processor');
      this.playbackNode.connect(this.audioCtx.destination);
      this.playbackNode.port.onmessage = (event) => {
        if (event.data?.type === 'cleared' && this.pendingClearResolve) {
          const resolve = this.pendingClearResolve;
          this.pendingClearResolve = null;
          resolve({
            playedMs: event.data.playedMs ?? 0,
            totalScheduledMs: event.data.totalScheduledMs ?? 0,
          });
        }
      };
    }
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
  }

  async startVoice(): Promise<void> {
    try {
      await this.ensureAudioGraph();
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });

      const source = this.audioCtx!.createMediaStreamSource(this.micStream);
      this.captureNode = new AudioWorkletNode(this.audioCtx!, 'pcm-capture-processor');
      // Connect via silent gain so capture processor stays alive without feeding mic back to speakers
      const silentGain = this.audioCtx!.createGain();
      silentGain.gain.value = 0;
      source.connect(this.captureNode);
      this.captureNode.connect(silentGain);
      silentGain.connect(this.audioCtx!.destination);

      this.calibFrames = 0;
      this.noiseFloor = 0.008;
      this.inUtterance = false;
      this.speechFrames = 0;
      this.silenceFrames = 0;
      this.bargeInFrames = 0;

      this.captureNode.port.onmessage = (event) => {
        if (!this.micActive || event.data?.type !== 'audio') return;
        const rms: number = event.data.rms ?? 0;
        const pcm: ArrayBuffer = event.data.pcm;
        this.callbacks.onAudioLevel?.(rms);
        this.handleCaptureFrame(rms, pcm);
      };

      this.micActive = true;
      this.send({ type: 'voice_start' });
      this.callbacks.onMicStateChange(true);
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow mic access or use the text chat below.'
          : err instanceof Error
            ? `Microphone unavailable: ${err.message}`
            : 'Could not access microphone.';
      this.micActive = false;
      this.callbacks.onMicStateChange(false, message);
    }
  }

  private handleCaptureFrame(rms: number, pcm: ArrayBuffer) {
    // Each frame is 80ms @ 16kHz (1280 samples)
    if (this.calibFrames < 5) {
      this.calibFrames++;
      this.noiseFloor = Math.min(0.03, Math.max(0.005, this.noiseFloor * 0.6 + rms * 0.4));
    }

    const now = Date.now();
    const isSpeakingOrTail =
      this.currentStatus === 'speaking' || now - this.ttsEndAtMs < 260;

    if (isSpeakingOrTail) {
      // Higher threshold during TTS playback to prevent speaker echo self-interruption
      const bargeThreshold = Math.max(0.045, this.noiseFloor * 4.8);
      if (rms > bargeThreshold) {
        this.bargeInFrames++;
        // Require >= 240ms (3 frames) of sustained user speech to confirm genuine barge-in
        if (this.bargeInFrames >= 3) {
          this.bargeInFrames = 0;
          void this.triggerBargeIn(pcm);
        }
      } else {
        this.bargeInFrames = 0;
      }
      return;
    }

    // Normal listening / thinking VAD
    const speechThreshold = Math.max(0.015, this.noiseFloor * 2.6);
    if (rms > speechThreshold) {
      this.speechFrames++;
      this.silenceFrames = 0;
      if (!this.inUtterance && this.speechFrames >= 2) {
        this.inUtterance = true;
      }
      // If user starts speaking while agent is still thinking, cancel pending LLM/TTS
      if (this.currentStatus === 'thinking' && this.speechFrames >= 3) {
        void this.triggerBargeIn(pcm);
        return;
      }
    } else if (this.inUtterance) {
      this.silenceFrames++;
      // ~560ms (7 frames) of trailing silence -> end of user turn
      if (this.silenceFrames >= 7) {
        this.inUtterance = false;
        this.speechFrames = 0;
        this.silenceFrames = 0;
        this.send({ type: 'speech_end', clientTs: Date.now() });
        return;
      }
    } else {
      // Slowly adapt ambient noise floor while idle
      this.noiseFloor = Math.min(0.025, Math.max(0.004, this.noiseFloor * 0.96 + rms * 0.04));
      this.speechFrames = 0;
    }

    if (this.inUtterance || this.speechFrames > 0) {
      this.send({ type: 'audio_chunk', audio: arrayBufferToBase64(pcm) });
    }
  }

  async triggerBargeIn(initialPcm?: ArrayBuffer) {
    let timing = { playedMs: 0, totalScheduledMs: 0 };
    if (this.playbackNode) {
      timing = await new Promise<{ playedMs: number; totalScheduledMs: number }>((resolve) => {
        this.pendingClearResolve = resolve;
        this.playbackNode!.port.postMessage({ type: 'clear' });
        window.setTimeout(() => {
          if (this.pendingClearResolve) {
            this.pendingClearResolve = null;
            resolve({ playedMs: 0, totalScheduledMs: 0 });
          }
        }, 100);
      });
    }

    this.send({
      type: 'barge_in',
      playedMs: timing.playedMs,
      totalScheduledMs: timing.totalScheduledMs,
      turnId: this.activeTurnId ?? undefined,
    });
    this.activeTurnId = null;
    this.currentStatus = 'listening';
    this.inUtterance = true;
    this.speechFrames = 2;
    this.silenceFrames = 0;

    if (initialPcm) {
      this.send({ type: 'audio_chunk', audio: arrayBufferToBase64(initialPcm) });
    }
  }

  stopVoice() {
    this.micActive = false;
    this.inUtterance = false;
    this.playbackNode?.port.postMessage({ type: 'clear' });
    if (this.captureNode) {
      this.captureNode.disconnect();
      this.captureNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.send({ type: 'voice_stop' });
    this.callbacks.onMicStateChange(false);
  }

  dispose() {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }
    this.stopVoice();
    this.ws?.close();
    this.ws = null;
    void this.audioCtx?.close();
    this.audioCtx = null;
  }
}
