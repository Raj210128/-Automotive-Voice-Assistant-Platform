import { ArrowLeft, Scale, Trash2, Heart } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';
import { SmartImage } from './SmartImage';

interface ShortlistViewProps {
  vehicles: Vehicle[];
  highlightedIds?: string[];
  onBack: () => void;
  onShow: (id: string) => void;
  onRemove: (id: string) => void;
  onCompareAll: (ids: string[]) => void;
}

export function ShortlistView({
  vehicles,
  highlightedIds = [],
  onBack,
  onShow,
  onRemove,
  onCompareAll,
}: ShortlistViewProps) {
  return (
    <div className="animate-view-enter space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-card)] transition hover:border-[var(--border-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Showroom</span>
          </button>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)]">
            Saved Shortlist ({vehicles.length})
          </h2>
        </div>

        {vehicles.length >= 2 && (
          <button
            type="button"
            onClick={() => onCompareAll(vehicles.slice(0, 3).map((v) => v.id))}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Compare Top {Math.min(3, vehicles.length)}</span>
          </button>
        )}
      </div>

      {vehicles.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center">
          <Heart className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            Your shortlist is empty
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Save any vehicle with the heart icon, or ask Alex to shortlist a car for you.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {vehicles.map((v) => {
            const isSpotlit = highlightedIds.includes(v.id);
            return (
              <div
                key={v.id}
                className={`flex gap-4 rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-card)] transition ${
                  isSpotlit ? 'animate-spotlight' : 'border-[var(--border-subtle)]'
                }`}
              >
                <div className="h-24 w-32 shrink-0 overflow-hidden rounded-[var(--radius-md)] bg-[var(--bg-subtle)]">
                  <SmartImage
                    src={v.images.exterior.thumbUrl}
                    alt={`${v.make} ${v.model}`}
                    eager
                    onClick={() => onShow(v.id)}
                    className="h-full w-full cursor-pointer object-cover"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div>
                    <h3
                      onClick={() => onShow(v.id)}
                      className="cursor-pointer truncate text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent)]"
                    >
                      {v.year} {v.make} {v.model}
                    </h3>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {v.trim} · {v.mileage.toLocaleString('en-GB')} mi · {v.fuel}
                    </p>
                    <p className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums">
                      £{v.price.toLocaleString('en-GB')}{' '}
                      <span className="text-xs font-semibold text-[var(--accent)]">
                        (£{v.monthlyFinance}/mo*)
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => onShow(v.id)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      View details
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(v.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger)] hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
