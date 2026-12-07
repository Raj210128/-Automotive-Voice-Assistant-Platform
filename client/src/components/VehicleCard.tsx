import { Heart, Scale, ArrowUpRight } from 'lucide-react';
import type { Vehicle } from '@shared/schemas';
import { SmartImage } from './SmartImage';

interface VehicleCardProps {
  vehicle: Vehicle;
  index: number;
  inShortlist: boolean;
  inCompare: boolean;
  isHighlighted?: boolean;
  onShow: (id: string) => void;
  onToggleShortlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export function VehicleCard({
  vehicle,
  index,
  inShortlist,
  inCompare,
  isHighlighted = false,
  onShow,
  onToggleShortlist,
  onToggleCompare,
}: VehicleCardProps) {
  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] shadow-[var(--shadow-card)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card-hover)] ${
        isHighlighted
          ? 'animate-spotlight border-[var(--accent)]'
          : 'border-[var(--border-subtle)]'
      }`}
    >
      {/* Photo-led 16:10 header */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-subtle)]">
        <SmartImage
          src={vehicle.images.exterior.thumbUrl}
          alt={`${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.trim}`}
          eager={index < 6}
          onClick={() => onShow(vehicle.id)}
          className="h-full w-full cursor-pointer object-cover transition duration-300 group-hover:scale-[1.03]"
        />

        <span className="absolute left-3 top-3 rounded-[var(--radius-sm)] bg-[#111315]/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs tabular-nums">
          #{index + 1}
        </span>

        <button
          type="button"
          onClick={() => onToggleShortlist(vehicle.id)}
          aria-label={inShortlist ? 'Remove from shortlist' : 'Add to shortlist'}
          className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-[var(--radius-pill)] shadow-sm transition ${
            inShortlist
              ? 'bg-[var(--danger)] text-white'
              : 'bg-white/90 text-[var(--text-primary)] hover:bg-white hover:text-[var(--danger)]'
          }`}
        >
          <Heart className={`h-4 w-4 ${inShortlist ? 'fill-current' : ''}`} />
        </button>

        {vehicle.images.exterior.representative && (
          <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-[var(--radius-sm)] bg-[#111315]/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90">
            Representative
          </span>
        )}
      </div>

      {/* Card body */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {vehicle.year} · {vehicle.bodyType}
            </p>
            <h3
              onClick={() => onShow(vehicle.id)}
              className="mt-0.5 cursor-pointer truncate text-base font-bold text-[var(--text-primary)] transition group-hover:text-[var(--accent)]"
            >
              {vehicle.make} {vehicle.model}
            </h3>
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {vehicle.trim} · {vehicle.colour}
            </p>
          </div>

          <div className="shrink-0 text-right tabular-nums">
            <div className="font-display text-lg font-extrabold leading-tight text-[var(--text-primary)]">
              £{vehicle.price.toLocaleString('en-GB')}
            </div>
            <div className="mt-0.5 whitespace-nowrap text-xs font-semibold text-[var(--accent)]">
              £{vehicle.monthlyFinance}/mo*
            </div>
          </div>
        </div>

        {/* Clean 2x2 spec line */}
        <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)] tabular-nums">
          <div>
            <span className="text-[var(--text-muted)]">Mileage: </span>
            <span className="font-medium text-[var(--text-primary)]">
              {vehicle.mileage.toLocaleString('en-GB')} mi
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Fuel: </span>
            <span className="font-medium text-[var(--text-primary)]">
              {vehicle.fuel === 'Plug-in Hybrid' ? 'PHEV' : vehicle.fuel}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Box: </span>
            <span className="font-medium text-[var(--text-primary)]">
              {vehicle.transmission === 'Automatic' ? 'Auto' : 'Manual'}
            </span>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">
              {vehicle.mpgOrEvRange.unit === 'miles' ? 'Range: ' : 'Econ: '}
            </span>
            <span className="font-medium text-[var(--text-primary)]">
              {vehicle.mpgOrEvRange.label.replace(' Combined', '')}
            </span>
          </div>
        </dl>

        {/* Actions */}
        <div className="mt-4 flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onShow(vehicle.id)}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-[var(--radius-md)] bg-[var(--text-primary)] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[var(--accent)]"
          >
            <span>View Car</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onToggleCompare(vehicle.id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-2 text-xs font-semibold transition ${
              inCompare
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{inCompare ? 'Added' : 'Compare'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
