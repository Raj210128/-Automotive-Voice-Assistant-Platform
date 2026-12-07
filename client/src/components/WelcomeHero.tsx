import { Mic, MessageSquare, Sparkles, X } from 'lucide-react';

interface WelcomeHeroProps {
  totalVehicles: number;
  micActive: boolean;
  onStartVoice: () => void;
  onTryPrompt: (prompt: string) => void;
  onDismiss: () => void;
}

const EXAMPLE_PROMPTS = [
  'Show me automatic hybrid SUVs under £22,000',
  'What electric family cars have over 250 miles range?',
  'Find a low-mileage hatchback under £250 a month',
  'Compare the first two cars side by side',
];

export function WelcomeHero({
  totalVehicles,
  micActive,
  onStartVoice,
  onTryPrompt,
  onDismiss,
}: WelcomeHeroProps) {
  return (
    <section
      aria-label="Welcome guide"
      className="animate-view-enter relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss welcome guide"
        className="absolute right-3.5 top-3.5 rounded-[var(--radius-sm)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent)]">
            <Sparkles className="h-3 w-3" />
            <span>CONSULTATIVE VOICE SHOWROOM · {totalVehicles} UK VEHICLES</span>
          </div>
          <h2 className="mt-2.5 text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Find the right car by talking naturally
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
            Tell Alex your budget, passenger needs, or preferred fuel. The showroom updates as you speak—or click any prompt below to try it out.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartVoice}
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
            >
              <Mic className="h-3.5 w-3.5" />
              {micActive ? 'Voice Listening Active' : 'Start Voice Conversation'}
            </button>
            <span className="text-xs text-[var(--text-muted)]">
              No wake word required · Interrupt anytime
            </span>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:w-[430px] lg:shrink-0">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onTryPrompt(prompt)}
              className="group flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
            >
              <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <span className="leading-snug">&ldquo;{prompt}&rdquo;</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
