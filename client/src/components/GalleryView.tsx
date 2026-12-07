import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { GalleryTab, Vehicle } from '@shared/schemas';
import { SmartImage } from './SmartImage';

interface GalleryViewProps {
  vehicle: Vehicle;
  activeTab: GalleryTab;
  onChangeTab: (tab: GalleryTab) => void;
  onBack: () => void;
}

export function GalleryView({
  vehicle,
  activeTab,
  onChangeTab,
  onBack,
}: GalleryViewProps) {
  const image = vehicle.images[activeTab];

  return (
    <div className="animate-view-enter space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-card)] transition hover:border-[var(--border-strong)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div
          role="tablist"
          aria-label="Gallery perspective"
          className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'exterior'}
            onClick={() => onChangeTab('exterior')}
            className={`rounded-[var(--radius-sm)] px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'exterior'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Exterior
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'interior'}
            onClick={() => onChangeTab('interior')}
            className={`rounded-[var(--radius-sm)] px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'interior'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Interior
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        {/* Soft neutral studio backdrop instead of harsh black */}
        <div className="flex aspect-[16/10] max-h-[520px] w-full items-center justify-center bg-[var(--bg-subtle)] p-2 sm:p-4">
          <SmartImage
            src={image.thumbUrl}
            alt={`${vehicle.year} ${vehicle.make} ${vehicle.model} ${activeTab}`}
            eager
            className="h-full w-full rounded-[var(--radius-md)] object-contain"
          />
        </div>

        {/* Bottom thumbnail switcher + Wikimedia attribution */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] p-4">
          <div className="flex items-center gap-2.5">
            {(['exterior', 'interior'] as GalleryTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onChangeTab(tab)}
                className={`h-12 w-20 overflow-hidden rounded-[var(--radius-sm)] border-2 transition ${
                  activeTab === tab
                    ? 'border-[var(--accent)]'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <SmartImage
                  src={vehicle.images[tab].thumbUrl}
                  alt={`${tab} thumbnail`}
                  eager
                  className="h-full w-full object-cover"
                />
              </button>
            ))}

            <div className="ml-2 text-xs text-[var(--text-secondary)]">
              <p className="font-bold text-[var(--text-primary)]">
                {vehicle.year} {vehicle.make} {vehicle.model} {vehicle.trim} —{' '}
                {activeTab === 'exterior' ? 'Exterior' : 'Interior'}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {image.representative ? 'Representative model photo · ' : ''}
                {image.author} · {image.license}
              </p>
            </div>
          </div>

          <a
            href={image.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
          >
            <span>Wikimedia Source</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
