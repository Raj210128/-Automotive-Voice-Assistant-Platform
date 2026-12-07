import { ArrowLeft, Scale, Trash2 } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';

interface ShortlistViewProps {
  vehicles: Vehicle[];
  onBack: () => void;
  onShow: (id: string) => void;
  onRemove: (id: string) => void;
  onCompareAll: (ids: string[]) => void;
}

export function ShortlistView({
  vehicles,
  onBack,
  onShow,
  onRemove,
  onCompareAll,
}: ShortlistViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Browse
        </button>

        {vehicles.length >= 2 && (
          <button
            type="button"
            onClick={() => onCompareAll(vehicles.slice(0, 3).map((v) => v.id))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Scale className="h-4 w-4" />
            Compare Top {Math.min(3, vehicles.length)}
          </button>
        )}
      </div>

      {vehicles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          Your shortlist is empty. Click the heart icon on any car or ask Alex to shortlist a car for you.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {vehicles.map((v) => (
            <div
              key={v.id}
              className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <img
                src={v.images.exterior.thumbUrl}
                alt={`${v.make} ${v.model}`}
                className="h-28 w-36 shrink-0 cursor-pointer rounded-xl object-cover"
                onClick={() => onShow(v.id)}
              />
              <div className="flex flex-1 flex-col justify-between">
                <div>
                  <h3
                    onClick={() => onShow(v.id)}
                    className="cursor-pointer font-bold text-slate-900 hover:text-emerald-700"
                  >
                    {v.year} {v.make} {v.model}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {v.trim} · {v.mileage.toLocaleString('en-GB')} mi · {v.fuel}
                  </p>
                  <p className="mt-1 text-base font-extrabold text-slate-900">
                    £{v.price.toLocaleString('en-GB')}{' '}
                    <span className="text-xs font-medium text-emerald-700">
                      (£{v.monthlyFinance}/mo*)
                    </span>
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => onShow(v.id)}
                    className="text-xs font-semibold text-slate-900 underline"
                  >
                    View details
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(v.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
