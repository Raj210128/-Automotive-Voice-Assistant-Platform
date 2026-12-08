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
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import type {
  AgentStatus,
  BodyType,
  FuelType,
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
import { getApiUrl } from './config';
import { VoiceWsClient } from './audio/voiceClient';
import { VehicleCard } from './components/VehicleCard';
import { VehicleDetailView } from './components/VehicleDetailView';
import { CompareView } from './components/CompareView';
import { GalleryView } from './components/GalleryView';
import { ShortlistView } from './components/ShortlistView';
import { TranscriptPanel } from './components/TranscriptPanel';
import { WelcomeHero } from './components/WelcomeHero';
import { VoiceDock } from './components/VoiceDock';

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
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uiState, setUiState] = useState<SessionUIState>(INITIAL_UI_STATE);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [status, setStatus] = useState<AgentStatus>('idle');
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [latestLatency, setLatestLatency] = useState<LatencyMetrics | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [showAttributions, setShowAttributions] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);

  const clientRef = useRef<VoiceWsClient | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const byId = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles]
  );

  const uniqueMakes = useMemo(
    () => Array.from(new Set(vehicles.map((v) => v.make))).sort(),
    [vehicles]
  );

  const fetchInventory = useCallback(() => {
    setLoadingVehicles(true);
    setLoadError(null);
    fetch(getApiUrl('/api/vehicles'))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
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
        setLoadError('Unable to load vehicle inventory from the server.');
      })
      .finally(() => {
        setLoadingVehicles(false);
      });
  }, []);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  const triggerSpotlight = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setHighlightedIds(ids);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedIds([]);
    }, 2600);
  }, []);

  const handleServerMessage = useCallback(
    (msg: ServerWsMessage) => {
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

        case 'ui_state': {
          const next = msg.uiState;
          setUiState(next);
          if (next.lastUpdatedBy === 'voice' || next.lastUpdatedBy === 'text') {
            if (next.view === 'detail' && next.selectedVehicleId) {
              triggerSpotlight([next.selectedVehicleId]);
            } else if (next.view === 'compare' && next.compareIds.length > 0) {
              triggerSpotlight(next.compareIds);
            } else if (next.view === 'shortlist' && next.shortlistIds.length > 0) {
              triggerSpotlight(next.shortlistIds);
            } else if (next.view === 'grid' && next.displayedIds.length > 0) {
              triggerSpotlight(next.displayedIds.slice(0, 3));
            }
          }
          break;
        }

        case 'transcript_delta':
          setWelcomeDismissed(true);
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
          setWelcomeDismissed(true);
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
    },
    [triggerSpotlight]
  );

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
        if (!active) setAudioLevel(0);
      },
      onAudioLevel: (rms) => {
        setAudioLevel(rms);
      },
    });
    clientRef.current = client;
    client.connect();

    return () => {
      client.dispose();
      clientRef.current = null;
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, [handleServerMessage]);

  const commitMouseUIState = useCallback(
    (updater: (prev: SessionUIState) => SessionUIState) => {
      setUiState((prev) => {
        const next = updater(prev);
        clientRef.current?.send({ type: 'ui_sync', uiState: next });
        return next;
      });
    },
    []
  );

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

  const handleOpenGallery = (id: string, tab: 'exterior' | 'interior') => {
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
      const compareIds = exists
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
    setWelcomeDismissed(true);
    if (micActive) {
      clientRef.current?.stopVoice();
    } else {
      void clientRef.current?.startVoice();
    }
  };

  const handleSendText = (text: string) => {
    setWelcomeDismissed(true);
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

  const lastCaptionMsg = messages.length > 0 ? messages[messages.length - 1] : null;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] pb-24 text-[var(--text-primary)]">
      {/* Crisp Retail Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() =>
                commitMouseUIState((prev) => ({
                  ...prev,
                  view: 'grid',
                  lastUpdatedBy: 'mouse',
                }))
              }
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
              aria-label="Go to showroom home"
            >
              <Car className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-[var(--text-primary)] sm:text-base">
                AutoConsult UK
              </h1>
              <p className="truncate text-[10px] font-medium text-[var(--text-muted)] sm:text-[11px]">
                {vehicles.length > 0
                  ? `${vehicles.length} UK vehicles`
                  : 'Online car showroom'}
              </p>
            </div>
          </div>

          <nav aria-label="Showroom navigation" className="flex items-center gap-2">
            {latestLatency?.endToFirstAudioMs !== undefined && (
              <span
                title="Measured End-of-Speech to First Audio latency"
                className="hidden items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums sm:inline-flex"
              >
                <Activity className="h-3 w-3 text-[var(--positive)]" />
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
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-semibold transition ${
                uiState.view === 'compare'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Compare</span>
              <span className="tabular-nums">({uiState.compareIds.length})</span>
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
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-semibold transition ${
                uiState.view === 'shortlist'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Heart className="h-3.5 w-3.5 text-[var(--danger)]" />
              <span className="hidden sm:inline">Shortlist</span>
              <span className="tabular-nums">({uiState.shortlistIds.length})</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMic}
              className={`hidden items-center gap-1.5 rounded-[var(--radius-md)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition sm:inline-flex ${
                micActive
                  ? 'bg-[var(--danger)] hover:opacity-90'
                  : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
              }`}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{micActive ? 'Stop Voice' : 'Talk to Alex'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open Alex chat"
              className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] xl:hidden"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={() => setShowAttributions(true)}
              aria-label="Image attributions and licences"
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Info className="h-4 w-4" />
            </button>
          </nav>
        </div>
      </header>

      {/* Error Banner */}
      {bannerError && (
        <div className="mx-auto mt-3 max-w-[1440px] px-4 sm:px-6">
          <div
            role="alert"
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-2.5 text-xs font-medium text-[var(--warning)]"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              aria-label="Dismiss alert"
              className="ml-3 rounded p-0.5 hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Car-First Layout + Slim Concierge Rail */}
      <main className="mx-auto flex max-w-[1440px] gap-6 px-4 py-5 sm:px-6">
        {/* Primary Car Content Stage */}
        <section className="min-w-0 flex-1 space-y-5">
          {!welcomeDismissed && messages.length === 0 && uiState.view === 'grid' && (
            <WelcomeHero
              totalVehicles={vehicles.length}
              micActive={micActive}
              onStartVoice={handleToggleMic}
              onTryPrompt={handleSendText}
              onDismiss={() => setWelcomeDismissed(true)}
            />
          )}

          {uiState.view === 'grid' && (
            <div key="view-grid" className="animate-view-enter space-y-4">
              {/* Filter Bar */}
              <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Browse &amp; Filter Stock</span>
                  </div>
                  {activeFilterEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => applyMouseFilters({}, true)}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Clear all filters
                    </button>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
                  <input
                    type="text"
                    placeholder="Search make, model, feature..."
                    aria-label="Search make, model or feature"
                    value={uiState.filters.query ?? ''}
                    onChange={(e) => applyMouseFilters({ query: e.target.value })}
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none sm:col-span-2"
                  />

                  <select
                    aria-label="Filter by make"
                    value={uiState.filters.make ?? ''}
                    onChange={(e) => applyMouseFilters({ make: e.target.value || undefined })}
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="">All Makes</option>
                    {uniqueMakes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by fuel"
                    value={uiState.filters.fuel ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        fuel: (e.target.value || undefined) as FuelType | undefined,
                      })
                    }
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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
                    aria-label="Filter by body type"
                    value={uiState.filters.bodyType ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        bodyType: (e.target.value || undefined) as BodyType | undefined,
                      })
                    }
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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
                    aria-label="Sort results"
                    value={uiState.filters.sortBy ?? 'relevance'}
                    onChange={(e) =>
                      applyMouseFilters({ sortBy: e.target.value as SortBy })
                    }
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="relevance">Best Match</option>
                    <option value="price_asc">Price: Low–High</option>
                    <option value="price_desc">Price: High–Low</option>
                    <option value="mileage_asc">Lowest Mileage</option>
                    <option value="year_desc">Newest First</option>
                    <option value="monthly_asc">Monthly: Low–High</option>
                  </select>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by transmission"
                    value={uiState.filters.transmission ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        transmission: (e.target.value || undefined) as Transmission | undefined,
                      })
                    }
                    className="h-8 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="">Any Gearbox</option>
                    <option value="Automatic">Automatic</option>
                    <option value="Manual">Manual</option>
                  </select>

                  <select
                    aria-label="Filter by maximum price"
                    value={uiState.filters.maxPrice ?? ''}
                    onChange={(e) =>
                      applyMouseFilters({
                        maxPrice: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="h-8 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="">Any Max Price</option>
                    <option value="15000">Up to £15,000</option>
                    <option value="20000">Up to £20,000</option>
                    <option value="25000">Up to £25,000</option>
                    <option value="30000">Up to £30,000</option>
                  </select>
                </div>

                {/* Removable Filter Chips */}
                {activeFilterEntries.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                    {activeFilterEntries.map(([key, val]) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]"
                      >
                        <span>
                          {key}: {String(val)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFilterKey(key)}
                          aria-label={`Remove ${key} filter`}
                          className="rounded-full p-0.5 hover:bg-black/10"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Loading / Error / Empty / Grid */}
              {loadingVehicles ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    >
                      <div className="skeleton-box aspect-[16/10] w-full" />
                      <div className="space-y-2.5 p-4">
                        <div className="skeleton-box h-3 w-20 rounded" />
                        <div className="skeleton-box h-5 w-3/4 rounded" />
                        <div className="skeleton-box h-3 w-1/2 rounded" />
                        <div className="skeleton-box h-9 w-full rounded-[var(--radius-md)]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="rounded-[var(--radius-lg)] border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-8 text-center">
                  <p className="text-sm font-semibold text-[var(--danger)]">{loadError}</p>
                  <button
                    type="button"
                    onClick={fetchInventory}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--danger)] px-4 py-2 text-xs font-semibold text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              ) : displayedVehicles.length === 0 ? (
                <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    No cars match all of those criteria
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Clear a filter or ask Alex to find the closest alternatives.
                  </p>
                  <button
                    type="button"
                    onClick={() => applyMouseFilters({}, true)}
                    className="mt-4 rounded-[var(--radius-md)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    Reset all filters
                  </button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {displayedVehicles.map((v, idx) => (
                    <VehicleCard
                      key={v.id}
                      vehicle={v}
                      index={idx}
                      inShortlist={uiState.shortlistIds.includes(v.id)}
                      inCompare={uiState.compareIds.includes(v.id)}
                      isHighlighted={highlightedIds.includes(v.id)}
                      onShow={handleShowVehicle}
                      onToggleShortlist={handleToggleShortlist}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {uiState.view === 'detail' && selectedVehicle && (
            <VehicleDetailView
              key={`detail-${selectedVehicle.id}`}
              vehicle={selectedVehicle}
              filters={uiState.filters}
              inShortlist={uiState.shortlistIds.includes(selectedVehicle.id)}
              inCompare={uiState.compareIds.includes(selectedVehicle.id)}
              isHighlighted={highlightedIds.includes(selectedVehicle.id)}
              onBack={handleGoBack}
              onOpenGallery={handleOpenGallery}
              onToggleShortlist={handleToggleShortlist}
              onToggleCompare={handleToggleCompare}
            />
          )}

          {uiState.view === 'compare' && (
            <CompareView
              key="view-compare"
              vehicles={compareVehicles}
              shortlistIds={uiState.shortlistIds}
              highlightedIds={highlightedIds}
              onBack={handleGoBack}
              onShow={handleShowVehicle}
              onRemoveCompare={handleToggleCompare}
              onToggleShortlist={handleToggleShortlist}
            />
          )}

          {uiState.view === 'gallery' && galleryVehicle && (
            <GalleryView
              key={`gallery-${galleryVehicle.id}`}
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
              key="view-shortlist"
              vehicles={shortlistVehicles}
              highlightedIds={highlightedIds}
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

        {/* Slim Desktop Concierge Rail */}
        <div className="hidden xl:block xl:w-[336px] xl:shrink-0">
          <div className="sticky top-20 h-[calc(100vh-7.5rem)] min-h-[460px]">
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
              onReconnect={() => clientRef.current?.connect()}
            />
          </div>
        </div>
      </main>

      {/* Mobile / Tablet Concierge Slide-over Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40 xl:hidden">
          <div className="h-full w-full max-w-sm p-3">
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
              onReconnect={() => clientRef.current?.connect()}
              onCloseDrawer={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Floating Bottom Voice Control & Live Caption Dock */}
      <VoiceDock
        status={status}
        micActive={micActive}
        audioLevel={audioLevel}
        captionText={lastCaptionMsg?.text ?? ''}
        captionRole={lastCaptionMsg?.role === 'user' || lastCaptionMsg?.role === 'assistant' ? lastCaptionMsg.role : null}
        onToggleMic={handleToggleMic}
        onOpenConcierge={() => setMobileDrawerOpen(true)}
      />

      {/* Image Attributions Modal */}
      {showAttributions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image Attributions"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Image Attributions &amp; Representative Photo Notice
              </h3>
              <button
                type="button"
                onClick={() => setShowAttributions(false)}
                aria-label="Close attributions dialog"
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[65vh] space-y-2 overflow-y-auto p-5 text-xs text-[var(--text-secondary)]">
              <p className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] p-3 text-[var(--text-primary)]">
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
                  className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{img.title}</p>
                    <p>
                      {img.author} · {img.license}
                    </p>
                  </div>
                  <a
                    href={img.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-semibold text-[var(--accent)] hover:underline"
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
