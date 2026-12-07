import { ArrowLeft, Heart, X } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';

interface CompareViewProps {
  vehicles: Vehicle[];
  shortlistIds: string[];
  onBack: () => void;
  onShow: (id: string) => void;
  onRemoveCompare: (id: string) => void;
  onToggleShortlist: (id: string) => void;
}

export function CompareView({
  vehicles,
  shortlistIds,
  onBack,
  onShow,
  onRemoveCompare,
  onToggleShortlist,
}: CompareViewProps) {
  const rows: Array<{
    label: string;
    render: (v: Vehicle) => string;
    best?: (vs: Vehicle[]) => string;
  }> = [
    {
      label: 'Cash Price',
      render: (v) => `£${v.price.toLocaleString('en-GB')}`,
      best: (vs) => vs.reduce((a, b) => (a.price < b.price ? a : b)).id,
    },
    {
      label: 'Indicative Monthly*',
      render: (v) => `£${v.monthlyFinance}/mo`,
      best: (vs) => vs.reduce((a, b) => (a.monthlyFinance < b.monthlyFinance ? a : b)).id,
    },
    { label: 'Year', render: (v) => `${v.year}`, best: (vs) => vs.reduce((a, b) => (a.year > b.year ? a : b)).id },
    {
      label: 'Mileage',
      render: (v) => `${v.mileage.toLocaleString('en-GB')} miles`,
      best: (vs) => vs.reduce((a, b) => (a.mileage < b.mileage ? a : b)).id,
    },
    { label: 'Fuel', render: (v) => v.fuel },
    { label: 'Transmission', render: (v) => v.transmission },
    { label: 'Body Type', render: (v) => v.bodyType },
    { label: 'Seats', render: (v) => `${v.seats}` },
    {
      label: 'Boot Space',
      render: (v) => `${v.bootSpaceLitres} L`,
      best: (vs) => vs.reduce((a, b) => (a.bootSpaceLitres > b.bootSpaceLitres ? a : b)).id,
    },
    { label: 'Efficiency / Range', render: (v) => v.mpgOrEvRange.label },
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <h2 className="text-lg font-bold text-slate-900">Side-by-Side Comparison</h2>
      </div>

      {vehicles.length < 2 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          Select at least 2 cars to compare side by side, or ask the assistant e.g. "compare the first two".
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70">
                <th className="w-40 p-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Attribute
                </th>
                {vehicles.map((v) => {
                  const saved = shortlistIds.includes(v.id);
                  return (
                    <th key={v.id} className="p-4 align-top">
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-slate-100">
                        <img
                          src={v.images.exterior.thumbUrl}
                          alt={`${v.make} ${v.model}`}
                          className="h-full w-full cursor-pointer object-cover"
                          onClick={() => onShow(v.id)}
                        />
                        <button
                          type="button"
                          onClick={() => onRemoveCompare(v.id)}
                          aria-label="Remove from comparison"
                          className="absolute right-2 top-2 rounded-full bg-black/65 p-1 text-white hover:bg-black"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onShow(v.id)}
                        className="mt-2 block text-left font-bold text-slate-900 hover:text-emerald-700"
                      >
                        {v.year} {v.make} {v.model}
                      </button>
                      <p className="text-xs font-normal text-slate-500">{v.trim}</p>
                      <button
                        type="button"
                        onClick={() => onToggleShortlist(v.id)}
                        className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          saved
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Heart className={`h-3 w-3 ${saved ? 'fill-current' : ''}`} />
                        {saved ? 'Shortlisted' : 'Shortlist'}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => {
                const bestId = row.best?.(vehicles);
                return (
                  <tr key={row.label} className="hover:bg-slate-50/60">
                    <td className="p-3.5 text-xs font-semibold text-slate-500">{row.label}</td>
                    {vehicles.map((v) => (
                      <td
                        key={v.id}
                        className={`p-3.5 text-sm ${
                          bestId === v.id
                            ? 'font-bold text-emerald-700'
                            : 'font-medium text-slate-800'
                        }`}
                      >
                        {row.render(v)}
                      </td>
                    ))}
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
