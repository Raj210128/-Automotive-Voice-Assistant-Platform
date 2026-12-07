import { useEffect, useRef, useState } from 'react';
import { Send, Mic, MicOff, AlertCircle, WifiOff, RefreshCw, X } from 'lucide-react';
import type { AgentStatus, TranscriptMessage } from '@shared/schemas';

interface TranscriptPanelProps {
  messages: TranscriptMessage[];
  status: AgentStatus;
  micActive: boolean;
  micError: string | null;
  connected: boolean;
  reconnecting: boolean;
  voiceEnabled: boolean;
  onSendText: (text: string) => void;
  onToggleMic: () => void;
  onReconnect?: () => void;
  onCloseDrawer?: () => void;
}

const TOOL_LABELS: Record<string, string> = {
  search_vehicles: 'Updated search',
  update_filters: 'Refined filters',
  show_vehicle: 'Opened vehicle',
  compare_vehicles: 'Compared cars',
  open_gallery: 'Opened gallery',
  shortlist_vehicle: 'Updated shortlist',
  go_back: 'Went back',
};

export function TranscriptPanel({
  messages,
  status,
  micActive,
  micError,
  connected,
  reconnecting,
  voiceEnabled,
  onSendText,
  onToggleMic,
  onReconnect,
  onCloseDrawer,
}: TranscriptPanelProps) {
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length > 0 && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendText(trimmed);
    setInput('');
  };

  return (
    <aside
      aria-label="Alex Concierge Conversation"
      className="flex h-full flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Alex · Car Concierge</h2>
          <p className="text-[11px] text-[var(--text-muted)]">
            {connected
              ? 'Voice & chat synced to showroom'
              : reconnecting
                ? 'Reconnecting...'
                : 'Disconnected'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${
              status === 'listening'
                ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                : status === 'thinking'
                  ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                  : status === 'speaking'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : status === 'error'
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </span>

          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close concierge drawer"
              className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] xl:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Disconnected State */}
      {!connected && (
        <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{reconnecting ? 'Reconnecting to server...' : 'Connection lost'}</span>
          </div>
          {onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Mic Denied / Error State */}
      {micError && (
        <div className="mx-3 mt-3 flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-2.5 text-xs text-[var(--danger)]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {!voiceEnabled && (
        <div className="mx-3 mt-3 rounded-[var(--radius-md)] border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-2.5 text-xs text-[var(--warning)]">
          Mistral API key is not configured on the server. Browsing works; add <code>MISTRAL_API_KEY</code> to enable Alex.
        </div>
      )}

      {/* Messages */}
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {messages.length === 0 && (
          <div className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              Ready when you are
            </p>
            <p className="mt-1">
              Click the microphone to speak hands-free, or ask a question below. You can interrupt Alex at any moment.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`animate-view-enter flex flex-col ${
              m.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[90%] rounded-[var(--radius-lg)] px-3.5 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                m.role === 'user'
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
              } ${!m.final ? 'opacity-80' : ''}`}
            >
              {m.text}
              {m.interrupted && (
                <span className="ml-2 inline-block rounded-[var(--radius-sm)] bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                  Interrupted
                </span>
              )}
            </div>

            {m.toolCalls && m.toolCalls.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {Array.from(new Set(m.toolCalls)).map((tool) => (
                  <span
                    key={`${m.id}-${tool}`}
                    className="rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]"
                  >
                    {TOOL_LABELS[tool] ?? tool}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="border-t border-[var(--border-subtle)] p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            aria-label={micActive ? 'Stop voice' : 'Start voice'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition ${
              micActive
                ? 'bg-[var(--danger)] text-white'
                : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
            }`}
          >
            {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Alex about any car..."
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--text-primary)] text-white transition hover:bg-[var(--accent)] disabled:opacity-35"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
}
