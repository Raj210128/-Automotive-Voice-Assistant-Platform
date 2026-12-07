import { ArrowLeft, Heart, Images, Scale, CheckCircle2 } from 'lucide-react';
import type { GalleryTab, Vehicle } from '@shared/schemas';

interface VehicleDetailViewProps {
  vehicle: Vehicle;
  inShortlist: boolean;
  inCompare: boolean;
  onBack: () => void;
  onOpenGallery: (id: string, tab: GalleryTab) => void;
  onToggleShortlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export function VehicleDetailView({
  vehicle,
  inShortlist,
  inCompare,
  onBack,
  onOpenGallery,
  onToggleShortlist,
  onToggleCompare,
}: VehicleDetailViewProps) {
  const specs = [
    ['Cash Price', `£${vehicle.price.toLocaleString('en-GB')}`],
    ['Indicative Finance*', `£${vehicle.monthlyFinance}/mo`],
    ['Mileage', `${vehicle.mileage.toLocaleString('en-GB')} miles`],
    ['Fuel Type', vehicle.fuel],
    ['Transmission', vehicle.transmission],
    ['Body Type', vehicle.bodyType],
    ['Seats', `${vehicle.seats} seats`],
    ['Boot Space', `${vehicle.bootSpaceLitres} litres`],
    [vehicle.mpgOrEvRange.unit === 'miles' ? 'EV Range (WLTP)' : 'Economy', vehicle.mpgOrEvRange.label],
    ['Power', `${vehicle.powerBhp} bhp`],
    ['Insurance Group', `Group ${vehicle.insuranceGroup} (ABI)`],
    ['Previous Owners', `${vehicle.owners}`],
    ['Colour', vehicle.colour],
    ['Stock ID', vehicle.id],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleCompare(vehicle.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
              inCompare
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Scale className="h-4 w-4" />
            {inCompare ? 'In Comparison' : 'Add to Compare'}
          </button>
          <button
            type="button"
            onClick={() => onToggleShortlist(vehicle.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              inShortlist
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Heart className={`h-4 w-4 ${inShortlist ? 'fill-current' : ''}`} />
            {inShortlist ? 'Shortlisted' : 'Save to Shortlist'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
            <img
              src={vehicle.images.exterior.thumbUrl}
              alt={`${vehicle.year} ${vehicle.make} ${vehicle.model} exterior`}
              className="h-full w-full object-cover cursor-pointer"
              onClick={() => onOpenGallery(vehicle.id, 'exterior')}
            />
            {vehicle.images.exterior.representative && (
              <span className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
                Representative model image · {vehicle.images.exterior.license}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onOpenGallery(vehicle.id, 'exterior')}
              className="group relative aspect-[16/9] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-left"
            >
              <img
                src={vehicle.images.exterior.thumbUrl}
                alt="Exterior thumbnail"
                className="h-full w-full object-cover transition group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent p-2.5 text-xs font-semibold text-white">
                <span>Exterior Gallery</span>
                <Images className="h-3.5 w-3.5" />
              </div>
            </button>
            <button
              type="button"
              onClick={() => onOpenGallery(vehicle.id, 'interior')}
              className="group relative aspect-[16/9] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-left"
            >
              <img
                src={vehicle.images.interior.thumbUrl}
                alt="Interior thumbnail"
                className="h-full w-full object-cover transition group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent p-2.5 text-xs font-semibold text-white">
                <span>Interior Gallery</span>
                <Images className="h-3.5 w-3.5" />
              </div>
            </button>
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {vehicle.make} · {vehicle.bodyType}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
              {vehicle.year} {vehicle.make} {vehicle.model}
            </h2>
            <p className="text-sm font-medium text-slate-600">{vehicle.trim}</p>

            <div className="mt-4 flex items-baseline gap-3 rounded-xl bg-slate-50 p-3.5">
              <span className="text-3xl font-extrabold text-slate-900">
                £{vehicle.price.toLocaleString('en-GB')}
              </span>
              <span className="text-sm font-semibold text-emerald-700">
                or est. £{vehicle.monthlyFinance}/mo*
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              *Indicative finance estimate only; subject to status and full affordability checks.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Key Specifications
            </h3>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
              {specs.map(([label, val]) => (
                <div key={label} className="rounded-lg bg-slate-50 px-2.5 py-2">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-semibold text-slate-900">{val}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Included Features
            </h3>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {vehicle.features.map((feat) => (
                <li key={feat} className="flex items-center gap-1.5 text-xs text-slate-700">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
