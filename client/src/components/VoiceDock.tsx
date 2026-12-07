import { Mic, MicOff, Loader2, Volume2, AlertTriangle } from 'lucide-react';
import type { AgentStatus } from '@shared/schemas';

interface VoiceDockProps {
  status: AgentStatus;
  micActive: boolean;
  audioLevel: number;
  captionText: string;
  captionRole: 'user' | 'assistant' | null;
  onToggleMic: () => void;
  onOpenConcierge: () => void;
}

const STATE_CONFIG: Record<
  AgentStatus,
  { label: string; sublabel: string; pillClass: string }
> = {
  idle: {
    label: 'Ready',
    sublabel: 'Click mic to talk naturally',
    pillClass: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  },
  listening: {
    label: 'Listening',
    sublabel: 'Speak naturally — interrupt anytime',
    pillClass: 'bg-[var(--positive-soft)] text-[var(--positive)]',
  },
  thinking: {
    label: 'Thinking',
    sublabel: 'Checking stock & matching specs',
    pillClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  },
  speaking: {
    label: 'Speaking',
    sublabel: 'Speak to interrupt Alex',
    pillClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  },
  error: {
    label: 'Attention',
    sublabel: 'Check mic or connection',
    pillClass: 'bg-[var(--danger-soft)] text-[var(--danger)]',
  },
};

export function VoiceDock({
  status,
  micActive,
  audioLevel,
  captionText,
  captionRole,
  onToggleMic,
  onOpenConcierge,
}: VoiceDockProps) {
  const cfg = STATE_CONFIG[status];
  const barHeights = [0.45, 0.8, 1.0, 0.7, 0.9, 0.55, 0.75];
  const scaledRms = Math.min(1, Math.max(0.12, audioLevel * 12));

  return (
    <div
      role="region"
      aria-label="Live voice controls and captions"
      className="fixed bottom-3 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-3.5 py-2.5 shadow-[var(--shadow-elevated)] backdrop-blur-sm xl:left-[calc(50%-168px)]"
    >
      <div className="flex items-center gap-3">
        {/* Mic State Button */}
        <button
          type="button"
          onClick={onToggleMic}
          aria-label={micActive ? 'Stop voice conversation' : 'Start voice conversation'}
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-pill)] font-semibold transition focus-visible:outline-2 ${
            micActive
              ? status === 'speaking'
                ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                : 'bg-[var(--danger)] text-white hover:opacity-90'
              : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
          }`}
        >
          {status === 'thinking' ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : status === 'speaking' ? (
            <Volume2 className="h-5 w-5" />
          ) : status === 'error' ? (
            <AlertTriangle className="h-5 w-5" />
          ) : micActive ? (
            <MicOff className="h-5 w-5" />
          ) : (
            <Mic className="h-5 w-5" />
          )}
        </button>

        {/* Waveform & Live Captions */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${cfg.pillClass}`}
            >
              {cfg.label}
            </span>

            {/* Live Waveform Bars */}
            <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
              {barHeights.map((weight, i) => {
                if (status === 'speaking') {
                  return (
                    <span
                      key={i}
                      style={{ animationDelay: `${i * 90}ms` }}
                      className="speaking-bar h-3.5 w-1 rounded-full bg-[var(--accent)]"
                    />
                  );
                }
                if (status === 'listening' && micActive) {
                  const pct = Math.max(20, Math.round(weight * scaledRms * 100));
                  return (
                    <span
                      key={i}
                      style={{ height: `${pct}%` }}
                      className="w-1 rounded-full bg-[var(--positive)] transition-[height] duration-75"
                    />
                  );
                }
                if (status === 'thinking') {
                  return (
                    <span
                      key={i}
                      style={{ animationDelay: `${i * 110}ms` }}
                      className="h-1.5 w-1 animate-pulse rounded-full bg-[var(--warning)]"
                    />
                  );
                }
                return (
                  <span
                    key={i}
                    className="h-1 w-1 rounded-full bg-[var(--border-strong)]"
                  />
                );
              })}
            </div>

            <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
              {cfg.sublabel}
            </span>
          </div>

          <p className="mt-0.5 truncate text-xs font-medium text-[var(--text-primary)]">
            {captionText ? (
              <>
                <span className="mr-1.5 font-semibold text-[var(--text-secondary)]">
                  {captionRole === 'user' ? 'You:' : 'Alex:'}
                </span>
                {captionText}
              </>
            ) : (
              <span className="text-[var(--text-muted)]">
                Live captions appear here while you and Alex speak
              </span>
            )}
          </p>
        </div>

        {/* Mobile/Tablet Concierge Drawer Trigger */}
        <button
          type="button"
          onClick={onOpenConcierge}
          className="shrink-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)] xl:hidden"
        >
          Chat
        </button>
      </div>
    </div>
  );
}
