import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AgentStatus,
  ClientWsMessage,
  LatencyMetrics,
  ServerWsMessage,
  SessionUIState,
} from '../shared/schemas.js';
import type { InventoryStore } from './inventory.js';
import { SalesAgent } from './agent.js';
import { createInitialUIState } from './tools.js';
import { MistralRealtimeSttSession } from './mistralRealtimeStt.js';
import { MistralRealtimeTtsSession } from './mistralRealtimeTts.js';
import { TokenBucketRateLimiter } from './rateLimiter.js';
import type { LatencyTracker } from './metrics.js';

interface ActiveTurnContext {
  turnId: string;
  assistantMsgId: string;
  abortController: AbortController;
  tts: MistralRealtimeTtsSession | null;
  fullText: string;
  speechEndMs?: number;
  sttFinalMs?: number;
  llmFirstTokenMs?: number;
  ttsFirstAudioMs?: number;
}

function estimateHeardPrefix(fullText: string, playedMs: number, totalScheduledMs: number): string {
  const clean = fullText.trim();
  if (!clean) return '';
  if (totalScheduledMs <= 0 || playedMs <= 120) return '';
  const ratio = Math.min(1, Math.max(0, playedMs / totalScheduledMs));
  if (ratio >= 0.98) return clean;
  const approxIdx = Math.floor(clean.length * ratio);
  // Snap back to last word boundary
  const slice = clean.slice(0, approxIdx);
  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace > 0) {
    return slice.slice(0, lastSpace).trim();
  }
  return slice.trim();
}

export class VoiceGateway {
  private wss: WebSocketServer;
  private activeConnections = 0;
  private maxConcurrentSessions: number;
  private turnLimiter: TokenBucketRateLimiter;

  constructor(
    private readonly store: InventoryStore,
    private readonly latencyTracker: LatencyTracker,
    options?: {
      maxConcurrentSessions?: number;
      maxTurnsPerMinute?: number;
    }
  ) {
    this.wss = new WebSocketServer({ noServer: true });
    this.maxConcurrentSessions =
      options?.maxConcurrentSessions ??
      Number(process.env.WS_MAX_CONCURRENT_SESSIONS || 12);
    const maxTurnsPerMin =
      options?.maxTurnsPerMinute ?? Number(process.env.WS_MAX_TURNS_PER_MINUTE || 25);
    this.turnLimiter = new TokenBucketRateLimiter(maxTurnsPerMin, 60_000);

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
  }

  handleUpgrade(req: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) {
    if (this.activeConnections >= this.maxConcurrentSessions) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss.emit('connection', ws, req);
    });
  }

  private send(ws: WebSocket, msg: ServerWsMessage) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage) {
    this.activeConnections++;
    const sessionId = randomUUID();
    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';

    const apiKey = process.env.MISTRAL_API_KEY || '';
    const voiceEnabled = Boolean(apiKey);
    let uiState: SessionUIState = createInitialUIState(this.store);
    const agent = apiKey ? new SalesAgent(apiKey, this.store) : null;

    let stt: MistralRealtimeSttSession | null = null;
    let voiceActive = false;
    let activeTurn: ActiveTurnContext | null = null;
    let pendingSpeechEndMs: number | undefined;
    let userTranscriptMsgId = `u-${randomUUID()}`;
    let userTranscriptText = '';

    const setStatus = (status: AgentStatus) => {
      this.send(ws, { type: 'status', status });
    };

    const cancelActiveTurn = async (bargeInPayload?: {
      playedMs: number;
      totalScheduledMs: number;
    }) => {
      if (!activeTurn) return;
      const turn = activeTurn;
      activeTurn = null;
      turn.abortController.abort();
      if (turn.tts) {
        await turn.tts.abortAndClose();
      }
      this.send(ws, { type: 'tts_stop', turnId: turn.turnId });

      if (bargeInPayload && agent) {
        const heard = estimateHeardPrefix(
          turn.fullText,
          bargeInPayload.playedMs,
          bargeInPayload.totalScheduledMs
        );
        agent.truncateLastAssistantTurn(heard);
        this.send(ws, {
          type: 'transcript_truncated',
          id: turn.assistantMsgId,
          heardText: heard,
        });
      }
    };

    const runUserTurn = async (
      text: string,
      source: 'voice' | 'text',
      speechEndMs?: number,
      sttFinalMs?: number
    ) => {
      if (!agent) {
        this.send(ws, {
          type: 'error',
          code: 'MISSING_API_KEY',
          message: 'Server MISTRAL_API_KEY is not configured.',
          retryable: false,
        });
        setStatus('error');
        return;
      }

      const rate = this.turnLimiter.allow(`${clientIp}:${sessionId}`);
      if (!rate.allowed) {
        this.send(ws, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: `Too many requests. Please wait ${Math.ceil(rate.retryAfterMs / 1000)}s.`,
          retryable: true,
        });
        return;
      }

      await cancelActiveTurn();

      const turnId = `turn-${randomUUID()}`;
      const assistantMsgId = `a-${randomUUID()}`;
      const abortController = new AbortController();
      const shouldSpeak = source === 'voice' && voiceActive;

      let tts: MistralRealtimeTtsSession | null = null;

      const turnCtx: ActiveTurnContext = {
        turnId,
        assistantMsgId,
        abortController,
        tts: null,
        fullText: '',
        speechEndMs,
        sttFinalMs,
      };
      activeTurn = turnCtx;
      setStatus('thinking');

      const recordMetrics = () => {
        if (!turnCtx.speechEndMs) return;
        const endToFirstAudioMs = turnCtx.ttsFirstAudioMs
          ? turnCtx.ttsFirstAudioMs - turnCtx.speechEndMs
          : undefined;
        const metrics: LatencyMetrics = {
          turnId,
          speechEndMs: turnCtx.speechEndMs,
          sttFinalMs: turnCtx.sttFinalMs,
          llmFirstTokenMs: turnCtx.llmFirstTokenMs,
          ttsFirstAudioMs: turnCtx.ttsFirstAudioMs,
          endToFirstAudioMs,
          totalTurnMs: Date.now() - turnCtx.speechEndMs,
        };
        this.latencyTracker.record(metrics);
        this.send(ws, { type: 'metrics', metrics });
      };

      let ttsReadyPromise: Promise<void> | null = null;
      if (shouldSpeak) {
        tts = new MistralRealtimeTtsSession(apiKey, {
          onAudioStart: (sampleRate) => {
            if (abortController.signal.aborted) return;
            if (!turnCtx.ttsFirstAudioMs) {
              turnCtx.ttsFirstAudioMs = Date.now();
              recordMetrics();
            }
            setStatus('speaking');
            this.send(ws, { type: 'tts_audio_start', turnId, sampleRate });
          },
          onAudioDelta: (audio) => {
            if (abortController.signal.aborted) return;
            this.send(ws, { type: 'tts_audio_chunk', turnId, audio });
          },
          onAudioDone: () => {
            if (abortController.signal.aborted) return;
            this.send(ws, { type: 'tts_audio_end', turnId });
            setStatus(voiceActive ? 'listening' : 'idle');
          },
          onError: (message, retryable) => {
            this.send(ws, { type: 'error', code: 'TTS_ERROR', message, retryable });
          },
        });
        turnCtx.tts = tts;
        ttsReadyPromise = tts.open().catch((err) => {
          this.send(ws, {
            type: 'error',
            code: 'TTS_CONNECT_ERROR',
            message: err instanceof Error ? err.message : 'TTS connection failed',
            retryable: true,
          });
        });
      }

      const flushClauseToTts = (_force = false) => {
        // Stream tokens directly to Voxtral TTS 3 without artificial client buffering
      };

      try {
        const result = await agent.runTurn(
          text,
          uiState,
          source,
          {
            onFirstToken: () => {
              if (!turnCtx.llmFirstTokenMs) {
                turnCtx.llmFirstTokenMs = Date.now();
              }
            },
            onUIState: (nextState) => {
              if (abortController.signal.aborted) return;
              uiState = nextState;
              this.send(ws, { type: 'ui_state', uiState });
            },
            onTextDelta: (delta) => {
              if (abortController.signal.aborted) return;
              turnCtx.fullText += delta;
              this.send(ws, {
                type: 'transcript_delta',
                id: assistantMsgId,
                role: 'assistant',
                delta,
              });
              if (tts) {
                tts.appendText(delta);
              }
            },
          },
          abortController.signal
        );

        if (abortController.signal.aborted || result.aborted) {
          return;
        }

        uiState = result.uiState;
        this.send(ws, {
          type: 'transcript_final',
          message: {
            id: assistantMsgId,
            role: 'assistant',
            text: result.assistantText,
            final: true,
            timestamp: Date.now(),
            toolCalls: result.toolNamesCalled,
          },
        });

        if (tts) {
          if (ttsReadyPromise) await ttsReadyPromise;
          if (!abortController.signal.aborted) {
            flushClauseToTts(true);
            tts.flush();
          }
        } else {
          setStatus(voiceActive ? 'listening' : 'idle');
        }
      } catch (err) {
        if (abortController.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Assistant request failed';
        const isRateLimit = /429|rate limit/i.test(msg);
        this.send(ws, {
          type: 'error',
          code: isRateLimit ? 'MISTRAL_RATE_LIMIT' : 'AGENT_ERROR',
          message: isRateLimit
            ? 'Our AI assistant is momentarily busy. Please try again in a few seconds.'
            : msg,
          retryable: true,
        });
        setStatus(voiceActive ? 'listening' : 'idle');
      } finally {
        if (activeTurn?.turnId === turnId) {
          if (!tts) activeTurn = null;
        }
      }
    };

    this.send(ws, {
      type: 'session_ready',
      sessionId,
      uiState,
      voiceEnabled,
    });

    ws.on('message', async (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientWsMessage;
      } catch {
        this.send(ws, {
          type: 'error',
          code: 'BAD_JSON',
          message: 'Invalid WebSocket message JSON',
          retryable: false,
        });
        return;
      }

      switch (msg.type) {
        case 'ping':
          this.send(ws, { type: 'pong' });
          break;

        case 'ui_sync':
          uiState = msg.uiState;
          break;

        case 'text_turn': {
          const clean = msg.text.trim();
          if (!clean) break;
          this.send(ws, {
            type: 'transcript_final',
            message: {
              id: `u-${randomUUID()}`,
              role: 'user',
              text: clean,
              final: true,
              timestamp: Date.now(),
            },
          });
          await runUserTurn(clean, 'text');
          break;
        }

        case 'voice_start': {
          if (!apiKey) {
            this.send(ws, {
              type: 'error',
              code: 'MISSING_API_KEY',
              message: 'Voice requires MISTRAL_API_KEY on the server.',
              retryable: false,
            });
            break;
          }
          voiceActive = true;
          setStatus('listening');
          if (!stt) {
            stt = new MistralRealtimeSttSession(apiKey, {
              onDelta: (delta) => {
                userTranscriptText += delta;
                this.send(ws, {
                  type: 'transcript_delta',
                  id: userTranscriptMsgId,
                  role: 'user',
                  delta,
                });
              },
              onDone: (fullText) => {
                const sttFinalMs = Date.now();
                const finalText = (fullText || userTranscriptText).trim();
                userTranscriptText = '';
                const msgId = userTranscriptMsgId;
                userTranscriptMsgId = `u-${randomUUID()}`;
                const speechEnd = pendingSpeechEndMs ?? sttFinalMs;
                pendingSpeechEndMs = undefined;

                if (!finalText) {
                  setStatus(voiceActive ? 'listening' : 'idle');
                  return;
                }
                this.send(ws, {
                  type: 'transcript_final',
                  message: {
                    id: msgId,
                    role: 'user',
                    text: finalText,
                    final: true,
                    timestamp: sttFinalMs,
                  },
                });
                void runUserTurn(finalText, 'voice', speechEnd, sttFinalMs);
              },
              onError: (message, retryable) => {
                this.send(ws, { type: 'error', code: 'STT_ERROR', message, retryable });
              },
            });
            try {
              await stt.connect(16000);
            } catch (err) {
              this.send(ws, {
                type: 'error',
                code: 'STT_CONNECT_ERROR',
                message: err instanceof Error ? err.message : 'Could not start speech recognition',
                retryable: true,
              });
              voiceActive = false;
              setStatus('error');
            }
          }
          break;
        }

        case 'audio_chunk': {
          if (!voiceActive || !stt) break;
          await stt.appendAudioBase64(msg.audio);
          break;
        }

        case 'speech_end': {
          if (!voiceActive || !stt) break;
          pendingSpeechEndMs = Date.now();
          await stt.flushTurn();
          break;
        }

        case 'barge_in': {
          await cancelActiveTurn({
            playedMs: msg.playedMs,
            totalScheduledMs: msg.totalScheduledMs,
          });
          setStatus(voiceActive ? 'listening' : 'idle');
          break;
        }

        case 'playback_done': {
          if (activeTurn?.turnId === msg.turnId) {
            activeTurn = null;
          }
          setStatus(voiceActive ? 'listening' : 'idle');
          break;
        }

        case 'voice_stop': {
          voiceActive = false;
          await cancelActiveTurn();
          if (stt) {
            await stt.close();
            stt = null;
          }
          setStatus('idle');
          break;
        }
      }
    });

    ws.on('close', async () => {
      this.activeConnections = Math.max(0, this.activeConnections - 1);
      await cancelActiveTurn();
      if (stt) {
        await stt.close();
        stt = null;
      }
    });
  }
}
