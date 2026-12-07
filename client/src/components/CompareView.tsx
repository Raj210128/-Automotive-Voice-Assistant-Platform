import { useState } from 'react';
import { ArrowLeft, Heart, X, Scale } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';
import { SmartImage } from './SmartImage';

interface CompareViewProps {
  vehicles: Vehicle[];
  shortlistIds: string[];
  highlightedIds?: string[];
  onBack: () => void;
  onShow: (id: string) => void;
  onRemoveCompare: (id: string) => void;
  onToggleShortlist: (id: string) => void;
}

export function CompareView({
  vehicles,
  shortlistIds,
  highlightedIds = [],
  onBack,
  onShow,
  onRemoveCompare,
  onToggleShortlist,
}: CompareViewProps) {
  const [highlightDiffs, setHighlightDiffs] = useState(true);

  const rows: Array<{
    label: string;
    render: (v: Vehicle) => string;
    best?: (vs: Vehicle[]) => string | null;
  }> = [
    {
      label: 'Cash Price',
      render: (v) => `£${v.price.toLocaleString('en-GB')}`,
      best: (vs) => vs.reduce((a, b) => (a.price < b.price ? a : b)).id,
    },
    {
      label: 'Monthly Finance*',
      render: (v) => `£${v.monthlyFinance}/mo`,
      best: (vs) => vs.reduce((a, b) => (a.monthlyFinance < b.monthlyFinance ? a : b)).id,
    },
    {
      label: 'Year',
      render: (v) => `${v.year}`,
      best: (vs) => vs.reduce((a, b) => (a.year > b.year ? a : b)).id,
    },
    {
      label: 'Mileage',
      render: (v) => `${v.mileage.toLocaleString('en-GB')} mi`,
      best: (vs) => vs.reduce((a, b) => (a.mileage < b.mileage ? a : b)).id,
    },
    { label: 'Fuel Type', render: (v) => v.fuel },
    { label: 'Transmission', render: (v) => v.transmission },
    { label: 'Body Style', render: (v) => v.bodyType },
    { label: 'Seats', render: (v) => `${v.seats}` },
    {
      label: 'Boot Space',
      render: (v) => `${v.bootSpaceLitres} L`,
      best: (vs) => vs.reduce((a, b) => (a.bootSpaceLitres > b.bootSpaceLitres ? a : b)).id,
    },
    { label: 'Efficiency / Range', render: (v) => v.mpgOrEvRange.label.replace(' Combined', '') },
    {
      label: 'Power',
      render: (v) => `${v.powerBhp} bhp`,
      best: (vs) => vs.reduce((a, b) => (a.powerBhp > b.powerBhp ? a : b)).id,
    },
    {
      label: 'Insurance Group',
      render: (v) => `Group ${v.insuranceGroup}`,
      best: (vs) => vs.reduce((a, b) => (a.insuranceGroup < b.insuranceGroup ? a : b)).id,
    },
    { label: 'Owners', render: (v) => `${v.owners}` },
    { label: 'Colour', render: (v) => v.colour },
  ];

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
            <span>Back</span>
          </button>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)]">
            Side-by-Side Comparison
          </h2>
        </div>

        {vehicles.length >= 2 && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={highlightDiffs}
              onChange={(e) => setHighlightDiffs(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Highlight differences</span>
          </label>
        )}
      </div>

      {vehicles.length < 2 ? (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center">
          <Scale className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            Select at least 2 cars to compare
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Click &ldquo;Compare&rdquo; on any vehicle card, or ask Alex e.g. &ldquo;compare the first two&rdquo;.
          </p>
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[540px] table-fixed border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-[0_1px_0_var(--border-subtle)]">
              <tr>
                <th className="w-44 bg-[var(--bg-canvas)] p-3.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Specification
                </th>
                {vehicles.map((v) => {
                  const saved = shortlistIds.includes(v.id);
                  const isSpotlit = highlightedIds.includes(v.id);
                  return (
                    <th
                      key={v.id}
                      className={`p-3.5 align-top transition ${
                        isSpotlit ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] bg-[var(--bg-subtle)]">
                        <SmartImage
                          src={v.images.exterior.thumbUrl}
                          alt={`${v.make} ${v.model}`}
                          eager
                          onClick={() => onShow(v.id)}
                          className="h-full w-full cursor-pointer object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => onRemoveCompare(v.id)}
                          aria-label={`Remove ${v.make} ${v.model} from comparison`}
                          className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-[var(--radius-pill)] bg-[#111315]/75 text-white transition hover:bg-[#111315]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onShow(v.id)}
                            className="block truncate text-left text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent)]"
                          >
                            {v.year} {v.make} {v.model}
                          </button>
                          <p className="truncate text-xs font-normal text-[var(--text-secondary)]">
                            {v.trim}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleShortlist(v.id)}
                          aria-label={saved ? 'Remove from shortlist' : 'Add to shortlist'}
                          className={`shrink-0 rounded-[var(--radius-pill)] p-1.5 transition ${
                            saved
                              ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--danger)]'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {rows.map((row) => {
                const values = vehicles.map((v) => row.render(v));
                const allSame = new Set(values).size === 1;
                const bestId = !allSame ? row.best?.(vehicles) : null;
                const diffRowBg = highlightDiffs && !allSame ? 'bg-[#fafaf7]' : '';

                return (
                  <tr key={row.label} className={`${diffRowBg} transition-colors`}>
                    <td className="px-3.5 py-2.5 text-xs font-semibold text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span>{row.label}</span>
                        {highlightDiffs && !allSame && (
                          <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                        )}
                      </span>
                    </td>
                    {vehicles.map((v, idx) => {
                      const isBest = bestId === v.id;
                      return (
                        <td
                          key={v.id}
                          className={`px-3.5 py-2.5 text-sm ${
                            isBest
                              ? 'font-bold text-[var(--positive)]'
                              : allSame
                                ? 'text-[var(--text-muted)]'
                                : 'font-medium text-[var(--text-primary)]'
                          }`}
                        >
                          {values[idx]}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
