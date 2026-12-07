import { Heart, Scale, Eye, Fuel, Gauge, Shield } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';

interface VehicleCardProps {
  vehicle: Vehicle;
  index: number;
  inShortlist: boolean;
  inCompare: boolean;
  onShow: (id: string) => void;
  onToggleShortlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export function VehicleCard({
  vehicle,
  index,
  inShortlist,
  inCompare,
  onShow,
  onToggleShortlist,
  onToggleCompare,
}: VehicleCardProps) {
  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-emerald-400 hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
        <img
          src={vehicle.images.exterior.thumbUrl}
          alt={`${vehicle.year} ${vehicle.make} ${vehicle.model}`}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105 cursor-pointer"
          loading="lazy"
          onClick={() => onShow(vehicle.id)}
        />
        <span className="absolute left-2.5 top-2.5 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-xs font-semibold text-white">
          #{index + 1}
        </span>
        {vehicle.images.exterior.representative && (
          <span
            title="Representative model photo (Wikimedia Commons)"
            className="absolute bottom-2 right-2 rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm"
          >
            Representative photo
          </span>
        )}
        <button
          type="button"
          onClick={() => onToggleShortlist(vehicle.id)}
          aria-label={inShortlist ? 'Remove from shortlist' : 'Add to shortlist'}
          className={`absolute right-2.5 top-2.5 rounded-full p-2 shadow transition ${
            inShortlist
              ? 'bg-rose-500 text-white'
              : 'bg-white/90 text-slate-700 hover:bg-white hover:text-rose-500'
          }`}
        >
          <Heart className={`h-4 w-4 ${inShortlist ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              onClick={() => onShow(vehicle.id)}
              className="cursor-pointer text-base font-bold text-slate-900 hover:text-emerald-700"
            >
              {vehicle.year} {vehicle.make} {vehicle.model}
            </h3>
            <p className="text-xs font-medium text-slate-500">
              {vehicle.trim} · {vehicle.colour} · {vehicle.bodyType}
            </p>
          </div>
          <div className="text-right">
            <div className="text-lg font-extrabold text-slate-900">
              £{vehicle.price.toLocaleString('en-GB')}
            </div>
            <div className="text-[11px] font-medium text-emerald-700">
              est. £{vehicle.monthlyFinance}/mo*
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 text-slate-400" />
            <span>{vehicle.mileage.toLocaleString('en-GB')} miles</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Fuel className="h-3.5 w-3.5 text-slate-400" />
            <span>
              {vehicle.fuel} · {vehicle.transmission === 'Automatic' ? 'Auto' : 'Manual'}
            </span>
          </div>
          <div>{vehicle.mpgOrEvRange.label}</div>
          <div className="flex items-center gap-1">
            <Shield className="h-3.5 w-3.5 text-slate-400" />
            <span>Ins. grp {vehicle.insuranceGroup}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onShow(vehicle.id)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            Details
          </button>
          <button
            type="button"
            onClick={() => onToggleCompare(vehicle.id)}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              inCompare
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            {inCompare ? 'Comparing' : 'Compare'}
          </button>
        </div>
      </div>
    </div>
  );
}
