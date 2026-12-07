import { useEffect, useRef, useState } from 'react';
import { Send, Mic, MicOff, AlertCircle, Wrench } from 'lucide-react';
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
}

const STATUS_BADGE: Record<AgentStatus, { label: string; dot: string; bg: string }> = {
  idle: { label: 'Ready', dot: 'bg-slate-400', bg: 'bg-slate-100 text-slate-700' },
  listening: { label: 'Listening', dot: 'bg-emerald-500 animate-pulse', bg: 'bg-emerald-50 text-emerald-800' },
  thinking: { label: 'Thinking', dot: 'bg-amber-500 animate-ping', bg: 'bg-amber-50 text-amber-800' },
  speaking: { label: 'Speaking', dot: 'bg-sky-500 animate-pulse', bg: 'bg-sky-50 text-sky-800' },
  error: { label: 'Attention', dot: 'bg-rose-500', bg: 'bg-rose-50 text-rose-800' },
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
}: TranscriptPanelProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const badge = STATUS_BADGE[status];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendText(trimmed);
    setInput('');
  };

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Alex · AI Sales Specialist</h2>
          <p className="text-[11px] text-slate-500">
            {connected
              ? 'Continuous conversation · speak naturally or type'
              : reconnecting
                ? 'Reconnecting to voice server...'
                : 'Connecting...'}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${badge.bg}`}>
          <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
          {badge.label}
        </span>
      </div>

      {micError && (
        <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {!voiceEnabled && (
        <div className="mx-3 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
          Server <code>MISTRAL_API_KEY</code> is not configured yet. UI browsing works; add the key to <code>.env</code> to enable live AI chat & voice.
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-slate-800">Try saying or typing:</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>"I'm looking for a reliable family SUV under £22,000"</li>
              <li>"Show me automatic hybrids with low mileage"</li>
              <li>"Compare the second one with this"</li>
              <li>"Show me the interior photos"</li>
            </ul>
            <p className="mt-2 text-[11px] text-slate-500">
              Tip: Headphones give the cleanest hands-free interruption experience.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-800'
              } ${!m.final ? 'opacity-80' : ''}`}
            >
              {m.text}
              {m.interrupted && (
                <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  Interrupted
                </span>
              )}
            </div>
            {m.toolCalls && m.toolCalls.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {m.toolCalls.map((tool, i) => (
                  <span
                    key={`${m.id}-${tool}-${i}`}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                  >
                    <Wrench className="h-2.5 w-2.5" />
                    {tool}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-slate-100 p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            title={micActive ? 'Stop voice conversation' : 'Start hands-free voice'}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              micActive
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message (fallback)..."
            className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition hover:bg-slate-800 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
