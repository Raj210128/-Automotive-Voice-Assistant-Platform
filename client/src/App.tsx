import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  Heart,
  Scale,
  Mic,
  MicOff,
  SlidersHorizontal,
  X,
  Activity,
  Info,
} from 'lucide-react';
import type {
  AgentStatus,
  BodyType,
  FuelType,
  GalleryTab,
  LatencyMetrics,
  ServerWsMessage,
  SessionUIState,
  SortBy,
  TranscriptMessage,
  Transmission,
  UIViewSnapshot,
  Vehicle,
  VehicleFilters,
} from '@shared/schemas';
import { filterAndSortVehicles } from '@shared/filter';
import { VoiceWsClient } from './audio/voiceClient';
import { VehicleCard } from './components/VehicleCard';
import { VehicleDetailView } from './components/VehicleDetailView';
import { CompareView } from './components/CompareView';
import { GalleryView } from './components/GalleryView';
import { ShortlistView } from './components/ShortlistView';
import { TranscriptPanel } from './components/TranscriptPanel';

const INITIAL_UI_STATE: SessionUIState = {
  view: 'grid',
  filters: {},
  displayedIds: [],
  selectedVehicleId: null,
  compareIds: [],
  shortlistIds: [],
  galleryVehicleId: null,
  galleryTab: 'exterior',
  historyStack: [],
  lastUpdatedBy: 'init',
};

function snapshotOf(s: SessionUIState): UIViewSnapshot {
  return {
    view: s.view,
    filters: { ...s.filters },
    displayedIds: [...s.displayedIds],
    selectedVehicleId: s.selectedVehicleId,
    compareIds: [...s.compareIds],
    galleryVehicleId: s.galleryVehicleId,
    galleryTab: s.galleryTab,
  };
}

export function App() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [uiState, setUiState] = useState<SessionUIState>(INITIAL_UI_STATE);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [status, setStatus] = useState<AgentStatus>('idle');
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [latestLatency, setLatestLatency] = useState<LatencyMetrics | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [showAttributions, setShowAttributions] = useState(false);

  const clientRef = useRef<VoiceWsClient | null>(null);

  const byId = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles]
  );

  const uniqueMakes = useMemo(
    () => Array.from(new Set(vehicles.map((v) => v.make))).sort(),
    [vehicles]
  );

  useEffect(() => {
    fetch('/api/vehicles')
      .then((r) => r.json())
      .then((data: { vehicles?: Vehicle[] }) => {
        const list = data.vehicles ?? [];
        setVehicles(list);
        setUiState((prev) => {
          if (prev.displayedIds.length > 0) return prev;
          const initial = filterAndSortVehicles(list, prev.filters, 12);
          return { ...prev, displayedIds: initial.matches.map((v) => v.id) };
        });
      })
      .catch(() => {
        setBannerError('Could not load vehicle inventory from server.');
      });
  }, []);

  const handleServerMessage = useCallback((msg: ServerWsMessage) => {
    switch (msg.type) {
      case 'session_ready':
        setVoiceEnabled(msg.voiceEnabled);
        setUiState((prev) =>
          msg.uiState.displayedIds.length > 0 ? msg.uiState : prev
        );
        break;

      case 'status':
        setStatus(msg.status);
        break;

      case 'ui_state':
        setUiState(msg.uiState);
        break;

      case 'transcript_delta':
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          if (idx === -1) {
            return [
              ...prev,
              {
                id: msg.id,
                role: msg.role,
                text: msg.delta,
                final: false,
                timestamp: Date.now(),
              },
            ];
          }
          const copy = [...prev];
          copy[idx] = { ...copy[idx], text: copy[idx].text + msg.delta };
          return copy;
        });
        break;

      case 'transcript_final':
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.message.id);
          if (idx === -1) return [...prev, msg.message];
          const copy = [...prev];
          copy[idx] = msg.message;
          return copy;
        });
        break;

      case 'transcript_truncated':
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          if (idx === -1) return prev;
          if (!msg.heardText.trim()) {
            return prev.filter((m) => m.id !== msg.id);
          }
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            text: msg.heardText,
            final: true,
            interrupted: true,
          };
          return copy;
        });
        break;

      case 'metrics':
        setLatestLatency(msg.metrics);
        break;

      case 'error':
        setBannerError(msg.message);
        break;

      default:
        break;
    }
  }, []);

  useEffect(() => {
    const client = new VoiceWsClient({
      onServerMessage: handleServerMessage,
      onConnectionChange: (isConn, isReconn) => {
        setConnected(isConn);
        setReconnecting(Boolean(isReconn));
      },
      onMicStateChange: (active, err) => {
        setMicActive(active);
        setMicError(err ?? null);
      },
    });
    clientRef.current = client;
    client.connect();

    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [handleServerMessage]);

  const commitMouseUIState = useCallback((updater: (prev: SessionUIState) => SessionUIState) => {
    setUiState((prev) => {
      const next = updater(prev);
      clientRef.current?.send({ type: 'ui_sync', uiState: next });
      return next;
    });
  }, []);

  const applyMouseFilters = (patch: Partial<VehicleFilters>, clearAll = false) => {
    commitMouseUIState((prev) => {
      const nextFilters: VehicleFilters = clearAll ? {} : { ...prev.filters, ...patch };
      for (const k of Object.keys(nextFilters) as Array<keyof VehicleFilters>) {
        if (nextFilters[k] === undefined || nextFilters[k] === '') {
          delete nextFilters[k];
        }
      }
      const res = filterAndSortVehicles(vehicles, nextFilters, 12);
      return {
        ...prev,
        historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
        view: 'grid',
        filters: nextFilters,
        displayedIds: res.matches.map((v) => v.id),
        lastUpdatedBy: 'mouse',
      };
    });
  };

  const removeFilterKey = (key: keyof VehicleFilters) => {
    applyMouseFilters({ [key]: undefined });
  };

  const handleShowVehicle = (id: string) => {
    commitMouseUIState((prev) => ({
      ...prev,
      historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
      view: 'detail',
      selectedVehicleId: id,
      lastUpdatedBy: 'mouse',
    }));
  };

  const handleOpenGallery = (id: string, tab: GalleryTab) => {
    commitMouseUIState((prev) => ({
      ...prev,
      historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
      view: 'gallery',
      galleryVehicleId: id,
      galleryTab: tab,
      lastUpdatedBy: 'mouse',
    }));
  };

  const handleToggleShortlist = (id: string) => {
    commitMouseUIState((prev) => {
      const exists = prev.shortlistIds.includes(id);
      const shortlistIds = exists
        ? prev.shortlistIds.filter((x) => x !== id)
        : [...prev.shortlistIds, id];
      return {
        ...prev,
        shortlistIds,
        lastUpdatedBy: 'mouse',
      };
    });
  };

  const handleToggleCompare = (id: string) => {
    commitMouseUIState((prev) => {
      const exists = prev.compareIds.includes(id);
      let compareIds = exists
        ? prev.compareIds.filter((x) => x !== id)
        : [...prev.compareIds, id].slice(-3);
      return {
        ...prev,
        compareIds,
        lastUpdatedBy: 'mouse',
      };
    });
  };

  const handleGoBack = () => {
    commitMouseUIState((prev) => {
      if (prev.historyStack.length === 0) {
        return { ...prev, view: 'grid', lastUpdatedBy: 'mouse' };
      }
      const last = prev.historyStack[prev.historyStack.length - 1];
      return {
        ...prev,
        ...last,
        historyStack: prev.historyStack.slice(0, -1),
        lastUpdatedBy: 'mouse',
      };
    });
  };

  const handleToggleMic = () => {
    if (micActive) {
      clientRef.current?.stopVoice();
    } else {
      void clientRef.current?.startVoice();
    }
  };

  const handleSendText = (text: string) => {
    setBannerError(null);
    clientRef.current?.send({ type: 'text_turn', text });
  };

  const displayedVehicles = uiState.displayedIds
    .map((id) => byId.get(id))
    .filter((v): v is Vehicle => Boolean(v));
  const selectedVehicle = uiState.selectedVehicleId
    ? byId.get(uiState.selectedVehicleId) ?? null
    : null;
  const galleryVehicle = uiState.galleryVehicleId
    ? byId.get(uiState.galleryVehicleId) ?? null
    : null;
  const compareVehicles = uiState.compareIds
    .map((id) => byId.get(id))
    .filter((v): v is Vehicle => Boolean(v));
  const shortlistVehicles = uiState.shortlistIds
    .map((id) => byId.get(id))
    .filter((v): v is Vehicle => Boolean(v));

  const activeFilterEntries = Object.entries(uiState.filters).filter(
    ([, val]) => val !== undefined && val !== ''
  ) as Array<[keyof VehicleFilters, string | number]>;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                AutoConsult UK
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                {vehicles.length} verified UK vehicles · Voice & visual showroom
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {latestLatency?.endToFirstAudioMs !== undefined && (
              <span
                title="Measured End-of-Speech to First Audio latency"
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                <Activity className="h-3.5 w-3.5 text-emerald-600" />
                {latestLatency.endToFirstAudioMs} ms
              </span>
            )}

            <button
              type="button"
              onClick={() =>
                commitMouseUIState((prev) => ({
                  ...prev,
                  historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
                  view: 'compare',
                  lastUpdatedBy: 'mouse',
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Scale className="h-3.5 w-3.5" />
              Compare ({uiState.compareIds.length})
            </button>

            <button
              type="button"
              onClick={() =>
                commitMouseUIState((prev) => ({
                  ...prev,
                  historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
                  view: 'shortlist',
                  lastUpdatedBy: 'mouse',
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Heart className="h-3.5 w-3.5 text-rose-500" />
              Shortlist ({uiState.shortlistIds.length})
            </button>

            <button
              type="button"
              onClick={handleToggleMic}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition ${
                micActive
                  ? 'bg-rose-500 hover:bg-rose-600'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {micActive ? 'Stop Voice' : 'Talk to Alex'}
            </button>

            <button
              type="button"
              onClick={() => setShowAttributions(true)}
              title="Image licences & attributions"
              className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {bannerError && (
        <div className="mx-auto mt-3 max-w-7xl px-4">
          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="ml-3 rounded p-0.5 hover:bg-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-5 lg:grid-cols-12">
        {/* Left/Center Showroom Views */}
        <section className="space-y-4 lg:col-span-8">
          {uiState.view === 'grid' && (
            <>
              {/* Filter Bar */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filter Stock
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
                  <input
                    type="text"
                    placeholder="Search make/model..."
                    value={uiState.filters.query ?? ''}
                    onChange={(e) => applyMouseFilters({ query: e.target.value })}
                    className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />

                  <select
                    value={uiState.filters.make ?? ''}
                    onChange={(e) => applyMouseFilters({ make: e.target.value || undefined })}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">All Makes</option>
                    {uniqueMakes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <select
                    value={uiState.filters.fuel ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        fuel: (e.target.value || undefined) as FuelType | undefined,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">All Fuels</option>
                    {(['Petrol', 'Diesel', 'Hybrid', 'Plug-in Hybrid', 'Electric'] as FuelType[]).map(
                      (f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      )
                    )}
                  </select>

                  <select
                    value={uiState.filters.bodyType ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        bodyType: (e.target.value || undefined) as BodyType | undefined,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">All Body Types</option>
                    {(['Hatchback', 'SUV', 'Saloon', 'Estate', 'MPV', 'Coupe'] as BodyType[]).map(
                      (b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      )
                    )}
                  </select>

                  <select
                    value={uiState.filters.sortBy ?? 'relevance'}
                    onChange={(e) =>
                      applyMouseFilters({ sortBy: e.target.value as SortBy })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="relevance">Sort: Best Match</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                    <option value="mileage_asc">Lowest Mileage</option>
                    <option value="year_desc">Newest First</option>
                    <option value="monthly_asc">Monthly: Low to High</option>
                  </select>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                  <select
                    value={uiState.filters.transmission ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        transmission: (e.target.value || undefined) as Transmission | undefined,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Any Gearbox</option>
                    <option value="Automatic">Automatic</option>
                    <option value="Manual">Manual</option>
                  </select>

                  <select
                    value={uiState.filters.maxPrice ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        maxPrice: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Any Max Price</option>
                    <option value="15000">Up to £15,000</option>
                    <option value="20000">Up to £20,000</option>
                    <option value="25000">Up to £25,000</option>
                    <option value="30000">Up to £30,000</option>
                  </select>

                  {activeFilterEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => applyMouseFilters({}, true)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Clear all filters
                    </button>
                  )}
                </div>

                {/* Active Filter Chips */}
                {activeFilterEntries.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                    {activeFilterEntries.map(([key, val]) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                      >
                        <span>
                          {key}: {String(val)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFilterKey(key)}
                          className="rounded-full p-0.5 hover:bg-emerald-200"
                          aria-label={`Remove ${key} filter`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Results Grid */}
              {displayedVehicles.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
                  No cars match those exact filters. Clear a filter or ask Alex for the closest alternatives.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {displayedVehicles.map((v, idx) => (
                    <VehicleCard
                      key={v.id}
                      vehicle={v}
                      index={idx}
                      inShortlist={uiState.shortlistIds.includes(v.id)}
                      inCompare={uiState.compareIds.includes(v.id)}
                      onShow={handleShowVehicle}
                      onToggleShortlist={handleToggleShortlist}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {uiState.view === 'detail' && selectedVehicle && (
            <VehicleDetailView
              vehicle={selectedVehicle}
              inShortlist={uiState.shortlistIds.includes(selectedVehicle.id)}
              inCompare={uiState.compareIds.includes(selectedVehicle.id)}
              onBack={handleGoBack}
              onOpenGallery={handleOpenGallery}
              onToggleShortlist={handleToggleShortlist}
              onToggleCompare={handleToggleCompare}
            />
          )}

          {uiState.view === 'compare' && (
            <CompareView
              vehicles={compareVehicles}
              shortlistIds={uiState.shortlistIds}
              onBack={handleGoBack}
              onShow={handleShowVehicle}
              onRemoveCompare={handleToggleCompare}
              onToggleShortlist={handleToggleShortlist}
            />
          )}

          {uiState.view === 'gallery' && galleryVehicle && (
            <GalleryView
              vehicle={galleryVehicle}
              activeTab={uiState.galleryTab}
              onChangeTab={(tab) =>
                commitMouseUIState((prev) => ({
                  ...prev,
                  galleryTab: tab,
                  lastUpdatedBy: 'mouse',
                }))
              }
              onBack={handleGoBack}
            />
          )}

          {uiState.view === 'shortlist' && (
            <ShortlistView
              vehicles={shortlistVehicles}
              onBack={handleGoBack}
              onShow={handleShowVehicle}
              onRemove={handleToggleShortlist}
              onCompareAll={(ids) =>
                commitMouseUIState((prev) => ({
                  ...prev,
                  historyStack: [...prev.historyStack, snapshotOf(prev)].slice(-15),
                  view: 'compare',
                  compareIds: ids,
                  lastUpdatedBy: 'mouse',
                }))
              }
            />
          )}
        </section>

        {/* Right Sticky Voice / Transcript Sidebar */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 h-[calc(100vh-6.5rem)] min-h-[480px]">
            <TranscriptPanel
              messages={messages}
              status={status}
              micActive={micActive}
              micError={micError}
              connected={connected}
              reconnecting={reconnecting}
              voiceEnabled={voiceEnabled}
              onSendText={handleSendText}
              onToggleMic={handleToggleMic}
            />
          </div>
        </div>
      </main>

      {/* Attributions Modal */}
      {showAttributions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                Image Attributions & Representative Photo Notice
              </h3>
              <button
                type="button"
                onClick={() => setShowAttributions(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] space-y-2 overflow-y-auto p-5 text-xs text-slate-600">
              <p className="rounded-xl bg-slate-50 p-3 text-slate-700">
                All vehicle photographs are sourced from Wikimedia Commons under open licences (CC0, CC BY, CC BY-SA, Public Domain) and are{' '}
                <strong>representative model photos</strong> rather than photos of the exact synthetic stock vehicle.
              </p>
              {Array.from(
                new Map(
                  vehicles.map((v) => [v.images.exterior.sourceUrl, v.images.exterior])
                ).values()
              ).map((img) => (
                <div
                  key={img.sourceUrl}
                  className="flex items-center justify-between gap-2 border-b border-slate-100 py-2"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{img.title}</p>
                    <p>
                      {img.author} · {img.license}
                    </p>
                  </div>
                  <a
                    href={img.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-semibold text-emerald-700 hover:underline"
                  >
                    Source
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
