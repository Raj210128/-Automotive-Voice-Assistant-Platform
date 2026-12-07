import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { GalleryTab, Vehicle } from '@shared/schemas';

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => onChangeTab('exterior')}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              activeTab === 'exterior'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exterior
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('interior')}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              activeTab === 'interior'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Interior
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-slate-950">
          <img
            src={image.thumbUrl}
            alt={`${vehicle.year} ${vehicle.make} ${vehicle.model} ${activeTab}`}
            className="mx-auto max-h-[540px] w-full object-contain"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-xs text-slate-600">
          <div>
            <p className="font-bold text-slate-900">
              {vehicle.year} {vehicle.make} {vehicle.model} {vehicle.trim} —{' '}
              {activeTab === 'exterior' ? 'Exterior View' : 'Interior View'}
            </p>
            <p className="mt-0.5">
              {image.representative
                ? 'Representative model photo (not the exact VIN). '
                : ''}
              Photo: {image.title} · Author: {image.author} · Licence: {image.license}
            </p>
          </div>
          <a
            href={image.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Wikimedia Source
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
