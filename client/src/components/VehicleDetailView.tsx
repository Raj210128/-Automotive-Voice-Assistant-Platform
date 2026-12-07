import { ArrowLeft, Heart, Images, Scale, Check, Sparkles } from 'lucide-react';
import type { GalleryTab, Vehicle, VehicleFilters } from '@shared/schemas';
import { SmartImage } from './SmartImage';

interface VehicleDetailViewProps {
  vehicle: Vehicle;
  filters: VehicleFilters;
  inShortlist: boolean;
  inCompare: boolean;
  isHighlighted?: boolean;
  onBack: () => void;
  onOpenGallery: (id: string, tab: GalleryTab) => void;
  onToggleShortlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

function buildWhyThisSuitsYou(v: Vehicle, filters: VehicleFilters): string[] {
  const points: string[] = [];

  if (filters.maxPrice && v.price <= filters.maxPrice) {
    const headroom = filters.maxPrice - v.price;
    points.push(
      headroom >= 1000
        ? `Sits £${headroom.toLocaleString('en-GB')} under your £${filters.maxPrice.toLocaleString('en-GB')} budget at £${v.price.toLocaleString('en-GB')}.`
        : `Matches your £${filters.maxPrice.toLocaleString('en-GB')} budget at £${v.price.toLocaleString('en-GB')}.`
    );
  } else {
    points.push(
      `Priced at £${v.price.toLocaleString('en-GB')} (indicative £${v.monthlyFinance}/mo*) with ${v.owners} previous ${v.owners === 1 ? 'owner' : 'owners'}.`
    );
  }

  if (v.fuel === 'Electric') {
    points.push(`Zero tailpipe emissions with ${v.mpgOrEvRange.label} and smooth automatic driving.`);
  } else if (v.fuel === 'Hybrid' || v.fuel === 'Plug-in Hybrid') {
    points.push(`${v.fuel} powertrain returning ${v.mpgOrEvRange.label} for lower everyday fuel spend.`);
  } else {
    points.push(`Reliable ${v.fuel.toLowerCase()} ${v.transmission.toLowerCase()} setup returning ${v.mpgOrEvRange.label}.`);
  }

  if (v.bootSpaceLitres >= 450) {
    points.push(`Generous ${v.bootSpaceLitres}-litre boot and ${v.seats} seats handle family luggage comfortably.`);
  } else {
    points.push(`Compact ${v.bodyType.toLowerCase()} footprint with ${v.seats} seats and a ${v.bootSpaceLitres}-litre boot.`);
  }

  if (v.insuranceGroup <= 20) {
    points.push(`ABI Insurance Group ${v.insuranceGroup} helps keep annual insurance costs sensible.`);
  } else {
    points.push(`Strong ${v.powerBhp} bhp performance (trade-off: higher ABI Insurance Group ${v.insuranceGroup}).`);
  }

  return points;
}

export function VehicleDetailView({
  vehicle,
  filters,
  inShortlist,
  inCompare,
  isHighlighted = false,
  onBack,
  onOpenGallery,
  onToggleShortlist,
  onToggleCompare,
}: VehicleDetailViewProps) {
  const fitReasons = buildWhyThisSuitsYou(vehicle, filters);

  const specs: Array<[string, string]> = [
    ['Registration Year', `${vehicle.year}`],
    ['Mileage', `${vehicle.mileage.toLocaleString('en-GB')} miles`],
    ['Fuel Type', vehicle.fuel],
    ['Transmission', vehicle.transmission],
    ['Body Style', vehicle.bodyType],
    ['Seats', `${vehicle.seats}`],
    ['Boot Capacity', `${vehicle.bootSpaceLitres} litres`],
    [
      vehicle.mpgOrEvRange.unit === 'miles' ? 'EV Range (WLTP)' : 'Economy',
      vehicle.mpgOrEvRange.label,
    ],
    ['Power Output', `${vehicle.powerBhp} bhp`],
    ['Insurance Group', `Group ${vehicle.insuranceGroup} (ABI)`],
    ['Previous Owners', `${vehicle.owners}`],
    ['Exterior Colour', vehicle.colour],
  ];

  return (
    <div className="animate-view-enter space-y-6">
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-card)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleCompare(vehicle.id)}
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3.5 py-2 text-xs font-semibold transition ${
              inCompare
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{inCompare ? 'In Comparison' : 'Compare'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleShortlist(vehicle.id)}
            className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] px-4 py-2 text-xs font-semibold transition ${
              inShortlist
                ? 'bg-[var(--danger)] text-white'
                : 'bg-[var(--text-primary)] text-white hover:bg-[var(--accent)]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${inShortlist ? 'fill-current' : ''}`} />
            <span>{inShortlist ? 'Shortlisted' : 'Shortlist'}</span>
          </button>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Hero Media + Why This Suits You */}
        <div className="space-y-4 lg:col-span-7">
          <div
            className={`overflow-hidden rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] shadow-[var(--shadow-card)] ${
              isHighlighted ? 'animate-spotlight' : 'border-[var(--border-subtle)]'
            }`}
          >
            <div className="relative aspect-[16/10] w-full bg-[var(--bg-subtle)]">
              <SmartImage
                src={vehicle.images.exterior.thumbUrl}
                alt={`${vehicle.year} ${vehicle.make} ${vehicle.model} exterior`}
                eager
                onClick={() => onOpenGallery(vehicle.id, 'exterior')}
                className="h-full w-full cursor-pointer object-cover"
              />
              {vehicle.images.exterior.representative && (
                <span className="absolute bottom-3 left-3 rounded-[var(--radius-sm)] bg-[#111315]/75 px-2.5 py-1 text-[11px] font-medium text-white">
                  Representative model photo · {vehicle.images.exterior.license}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => onOpenGallery(vehicle.id, 'exterior')}
                className="group relative aspect-[16/9] overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] text-left"
              >
                <SmartImage
                  src={vehicle.images.exterior.thumbUrl}
                  alt="Exterior photo"
                  eager
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 py-2 text-xs font-semibold text-white">
                  <span>Exterior Gallery</span>
                  <Images className="h-3.5 w-3.5" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenGallery(vehicle.id, 'interior')}
                className="group relative aspect-[16/9] overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] text-left"
              >
                <SmartImage
                  src={vehicle.images.interior.thumbUrl}
                  alt="Interior photo"
                  eager
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 py-2 text-xs font-semibold text-white">
                  <span>Interior Gallery</span>
                  <Images className="h-3.5 w-3.5" />
                </div>
              </button>
            </div>
          </div>

          {/* Why This Suits You */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Why this suits you</span>
            </div>
            <ul className="mt-3 space-y-2 text-sm text-[var(--text-primary)]">
              {fitReasons.map((reason) => (
                <li key={reason} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span className="leading-snug">{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right: Pricing & Full Specifications */}
        <div className="space-y-5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] lg:col-span-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              {vehicle.year} · {vehicle.make} · {vehicle.bodyType}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {vehicle.make} {vehicle.model}
            </h2>
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {vehicle.trim} · {vehicle.colour}
            </p>

            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 tabular-nums">
              <div>
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Cash Price
                </span>
                <span className="font-display text-3xl font-extrabold text-[var(--text-primary)]">
                  £{vehicle.price.toLocaleString('en-GB')}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Indicative Finance*
                </span>
                <span className="text-base font-bold text-[var(--accent)]">
                  £{vehicle.monthlyFinance}/mo
                </span>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              *Indicative PCP/HP estimate only; subject to status and affordability checks.
            </p>
          </div>

          {/* 4 Headline Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 tabular-nums">
            <div className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">Mileage</div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {vehicle.mileage.toLocaleString('en-GB')} mi
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">Powertrain</div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {vehicle.fuel === 'Plug-in Hybrid' ? 'PHEV' : vehicle.fuel} · {vehicle.transmission}
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">Efficiency</div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {vehicle.mpgOrEvRange.label.replace(' Combined', '')}
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <div className="text-[11px] text-[var(--text-muted)]">Boot Space</div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {vehicle.bootSpaceLitres} L
              </div>
            </div>
          </div>

          {/* Structured Key-Value Spec Table */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Full Specification
            </h3>
            <dl className="mt-2 divide-y divide-[var(--border-subtle)] text-xs tabular-nums">
              {specs.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-2">
                  <dt className="text-[var(--text-secondary)]">{label}</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Features */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Equipment & Features
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {vehicle.features.map((feat) => (
                <span
                  key={feat}
                  className="rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  {feat}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
