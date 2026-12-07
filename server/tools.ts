import {
  CompareVehiclesArgsSchema,
  GoBackArgsSchema,
  OpenGalleryArgsSchema,
  SearchVehiclesArgsSchema,
  ShortlistVehicleArgsSchema,
  ShowVehicleArgsSchema,
  UpdateFiltersArgsSchema,
  type SessionUIState,
  type UIViewSnapshot,
  type Vehicle,
} from '../shared/schemas.js';
import type { InventoryStore } from './inventory.js';

export function createInitialUIState(store: InventoryStore): SessionUIState {
  const initial = store.search({}, 12);
  return {
    view: 'grid',
    filters: {},
    displayedIds: initial.matches.map((v) => v.id),
    selectedVehicleId: null,
    compareIds: [],
    shortlistIds: [],
    galleryVehicleId: null,
    galleryTab: 'exterior',
    historyStack: [],
    lastUpdatedBy: 'init',
  };
}

function snapshotOf(state: SessionUIState): UIViewSnapshot {
  return {
    view: state.view,
    filters: { ...state.filters },
    displayedIds: [...state.displayedIds],
    selectedVehicleId: state.selectedVehicleId,
    compareIds: [...state.compareIds],
    galleryVehicleId: state.galleryVehicleId,
    galleryTab: state.galleryTab,
  };
}

function pushHistory(state: SessionUIState): UIViewSnapshot[] {
  const next = [...state.historyStack, snapshotOf(state)];
  return next.slice(-15);
}

export function summarizeVehicleForLLM(v: Vehicle) {
  return {
    id: v.id,
    make: v.make,
    model: v.model,
    trim: v.trim,
    year: v.year,
    priceGbp: v.price,
    monthlyFinanceGbp: v.monthlyFinance,
    mileageMiles: v.mileage,
    fuel: v.fuel,
    transmission: v.transmission,
    bodyType: v.bodyType,
    seats: v.seats,
    bootSpaceLitres: v.bootSpaceLitres,
    efficiency: v.mpgOrEvRange.label,
    powerBhp: v.powerBhp,
    insuranceGroup: v.insuranceGroup,
    colour: v.colour,
    owners: v.owners,
    features: v.features,
  };
}

export const MISTRAL_TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'search_vehicles',
      description:
        'Search the UK car inventory with fresh criteria, replacing active search filters and showing matching vehicles in the grid.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Free-text keyword search (make, model, feature, colour)' },
          make: { type: 'string', description: 'Manufacturer e.g. Volkswagen, Kia, Tesla, Ford' },
          model: { type: 'string', description: 'Model name e.g. Qashqai, Golf, Model 3' },
          fuel: { type: 'string', enum: ['Petrol', 'Diesel', 'Hybrid', 'Plug-in Hybrid', 'Electric'] },
          transmission: { type: 'string', enum: ['Manual', 'Automatic'] },
          bodyType: { type: 'string', enum: ['Hatchback', 'SUV', 'Saloon', 'Estate', 'MPV', 'Coupe'] },
          minPrice: { type: 'integer', description: 'Minimum cash price in GBP' },
          maxPrice: { type: 'integer', description: 'Maximum cash price in GBP' },
          maxMonthlyFinance: { type: 'integer', description: 'Maximum indicative monthly finance in GBP' },
          maxMileage: { type: 'integer', description: 'Maximum mileage in miles' },
          minYear: { type: 'integer', description: 'Minimum registration year' },
          minSeats: { type: 'integer', description: 'Minimum number of seats' },
          minBootSpaceLitres: { type: 'integer', description: 'Minimum boot space in litres' },
          maxInsuranceGroup: { type: 'integer', description: 'Maximum UK ABI insurance group (1-50)' },
          colour: { type: 'string', description: 'Exterior colour' },
          sortBy: {
            type: 'string',
            enum: ['relevance', 'price_asc', 'price_desc', 'mileage_asc', 'year_desc', 'monthly_asc'],
          },
          limit: { type: 'integer', minimum: 1, maximum: 24 },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_filters',
      description:
        'Incrementally update or clear specific active search filters without wiping unrelated filters the user already set.',
      parameters: {
        type: 'object',
        properties: {
          set: {
            type: 'object',
            description: 'Filter keys to set or overwrite',
            properties: {
              query: { type: 'string' },
              make: { type: 'string' },
              model: { type: 'string' },
              fuel: { type: 'string', enum: ['Petrol', 'Diesel', 'Hybrid', 'Plug-in Hybrid', 'Electric'] },
              transmission: { type: 'string', enum: ['Manual', 'Automatic'] },
              bodyType: { type: 'string', enum: ['Hatchback', 'SUV', 'Saloon', 'Estate', 'MPV', 'Coupe'] },
              minPrice: { type: 'integer' },
              maxPrice: { type: 'integer' },
              maxMonthlyFinance: { type: 'integer' },
              maxMileage: { type: 'integer' },
              minYear: { type: 'integer' },
              minSeats: { type: 'integer' },
              minBootSpaceLitres: { type: 'integer' },
              maxInsuranceGroup: { type: 'integer' },
              colour: { type: 'string' },
              sortBy: {
                type: 'string',
                enum: ['relevance', 'price_asc', 'price_desc', 'mileage_asc', 'year_desc', 'monthly_asc'],
              },
            },
          },
          clearKeys: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'query',
                'make',
                'model',
                'fuel',
                'transmission',
                'bodyType',
                'minPrice',
                'maxPrice',
                'maxMonthlyFinance',
                'maxMileage',
                'minYear',
                'minSeats',
                'minBootSpaceLitres',
                'maxInsuranceGroup',
                'colour',
                'sortBy',
              ],
            },
            description: 'Specific filter keys to remove',
          },
          clearAll: { type: 'boolean', description: 'Clear all filters if true' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'show_vehicle',
      description: 'Open the full vehicle detail page for a specific vehicle ID.',
      parameters: {
        type: 'object',
        properties: {
          vehicleId: { type: 'string', description: 'The exact vehicle id (e.g. car-014)' },
        },
        required: ['vehicleId'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'compare_vehicles',
      description: 'Open the side-by-side comparison view for 2 or 3 vehicle IDs.',
      parameters: {
        type: 'object',
        properties: {
          vehicleIds: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
            maxItems: 3,
            description: 'Array of 2 or 3 exact vehicle IDs to compare',
          },
        },
        required: ['vehicleIds'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'open_gallery',
      description: 'Open the exterior or interior photo gallery for a specific vehicle.',
      parameters: {
        type: 'object',
        properties: {
          vehicleId: { type: 'string', description: 'Exact vehicle id' },
          view: { type: 'string', enum: ['exterior', 'interior'], default: 'exterior' },
        },
        required: ['vehicleId'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'shortlist_vehicle',
      description: 'Add, remove, or toggle a vehicle in the user shortlist.',
      parameters: {
        type: 'object',
        properties: {
          vehicleId: { type: 'string', description: 'Exact vehicle id' },
          action: { type: 'string', enum: ['add', 'remove', 'toggle'], default: 'add' },
        },
        required: ['vehicleId'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'go_back',
      description: 'Return to the previous view/screen in the UI navigation stack.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
];

export interface ToolExecutionResult {
  ok: boolean;
  uiState: SessionUIState;
  payload: Record<string, unknown>;
}

export function executeToolCall(
  name: string,
  rawArgs: unknown,
  currentState: SessionUIState,
  store: InventoryStore,
  source: 'voice' | 'text' = 'voice'
): ToolExecutionResult {
  try {
    switch (name) {
      case 'search_vehicles': {
        const parsed = SearchVehiclesArgsSchema.parse(rawArgs ?? {});
        const { limit = 12, ...filters } = parsed;
        const result = store.search(filters, limit);

        if (result.matches.length === 0) {
          const fallback = store.findClosestAlternatives(filters, 3);
          const nextState: SessionUIState = {
            ...currentState,
            historyStack: pushHistory(currentState),
            view: 'grid',
            filters,
            displayedIds: fallback.alternatives.map((v) => v.id),
            lastUpdatedBy: source,
          };
          return {
            ok: true,
            uiState: nextState,
            payload: {
              exactMatchCount: 0,
              appliedFilters: filters,
              noExactMatches: true,
              closestAlternativeReason: fallback.relaxedReason,
              closestAlternatives: fallback.alternatives.map(summarizeVehicleForLLM),
            },
          };
        }

        const nextState: SessionUIState = {
          ...currentState,
          historyStack: pushHistory(currentState),
          view: 'grid',
          filters,
          displayedIds: result.matches.map((v) => v.id),
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: {
            exactMatchCount: result.totalMatches,
            shownCount: result.matches.length,
            appliedFilters: filters,
            vehicles: result.matches.slice(0, 6).map(summarizeVehicleForLLM),
          },
        };
      }

      case 'update_filters': {
        const parsed = UpdateFiltersArgsSchema.parse(rawArgs ?? {});
        let nextFilters = parsed.clearAll ? {} : { ...currentState.filters };
        if (parsed.clearKeys) {
          for (const key of parsed.clearKeys) {
            delete nextFilters[key];
          }
        }
        if (parsed.set) {
          nextFilters = { ...nextFilters, ...parsed.set };
        }
        const result = store.search(nextFilters, 12);
        if (result.matches.length === 0) {
          const fallback = store.findClosestAlternatives(nextFilters, 3);
          const nextState: SessionUIState = {
            ...currentState,
            historyStack: pushHistory(currentState),
            view: 'grid',
            filters: nextFilters,
            displayedIds: fallback.alternatives.map((v) => v.id),
            lastUpdatedBy: source,
          };
          return {
            ok: true,
            uiState: nextState,
            payload: {
              exactMatchCount: 0,
              appliedFilters: nextFilters,
              noExactMatches: true,
              closestAlternativeReason: fallback.relaxedReason,
              closestAlternatives: fallback.alternatives.map(summarizeVehicleForLLM),
            },
          };
        }

        const nextState: SessionUIState = {
          ...currentState,
          historyStack: pushHistory(currentState),
          view: 'grid',
          filters: nextFilters,
          displayedIds: result.matches.map((v) => v.id),
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: {
            exactMatchCount: result.totalMatches,
            shownCount: result.matches.length,
            appliedFilters: nextFilters,
            vehicles: result.matches.slice(0, 6).map(summarizeVehicleForLLM),
          },
        };
      }

      case 'show_vehicle': {
        const { vehicleId } = ShowVehicleArgsSchema.parse(rawArgs);
        const vehicle = store.getById(vehicleId);
        if (!vehicle) {
          return {
            ok: false,
            uiState: currentState,
            payload: { error: `Vehicle ID "${vehicleId}" not found.` },
          };
        }
        const nextState: SessionUIState = {
          ...currentState,
          historyStack: pushHistory(currentState),
          view: 'detail',
          selectedVehicleId: vehicle.id,
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: { vehicle: summarizeVehicleForLLM(vehicle) },
        };
      }

      case 'compare_vehicles': {
        const { vehicleIds } = CompareVehiclesArgsSchema.parse(rawArgs);
        const uniqueIds = Array.from(new Set(vehicleIds));
        if (uniqueIds.length < 2) {
          return {
            ok: false,
            uiState: currentState,
            payload: { error: 'Need at least 2 distinct vehicle IDs to compare.' },
          };
        }
        const vehicles = uniqueIds.map((id) => store.getById(id)).filter((v): v is Vehicle => Boolean(v));
        if (vehicles.length !== uniqueIds.length) {
          return {
            ok: false,
            uiState: currentState,
            payload: { error: 'One or more vehicle IDs were not found.' },
          };
        }
        const nextState: SessionUIState = {
          ...currentState,
          historyStack: pushHistory(currentState),
          view: 'compare',
          compareIds: uniqueIds,
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: { comparedVehicles: vehicles.map(summarizeVehicleForLLM) },
        };
      }

      case 'open_gallery': {
        const { vehicleId, view } = OpenGalleryArgsSchema.parse(rawArgs);
        const vehicle = store.getById(vehicleId);
        if (!vehicle) {
          return {
            ok: false,
            uiState: currentState,
            payload: { error: `Vehicle ID "${vehicleId}" not found.` },
          };
        }
        const nextState: SessionUIState = {
          ...currentState,
          historyStack: pushHistory(currentState),
          view: 'gallery',
          galleryVehicleId: vehicle.id,
          galleryTab: view,
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: {
            vehicleId: vehicle.id,
            vehicleTitle: `${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.trim}`,
            galleryTab: view,
            representativeImage: vehicle.images[view].representative,
            attribution: `${vehicle.images[view].title} by ${vehicle.images[view].author} (${vehicle.images[view].license})`,
          },
        };
      }

      case 'shortlist_vehicle': {
        const { vehicleId, action } = ShortlistVehicleArgsSchema.parse(rawArgs);
        const vehicle = store.getById(vehicleId);
        if (!vehicle) {
          return {
            ok: false,
            uiState: currentState,
            payload: { error: `Vehicle ID "${vehicleId}" not found.` },
          };
        }
        const exists = currentState.shortlistIds.includes(vehicleId);
        let nextShortlist = [...currentState.shortlistIds];
        let performed: 'added' | 'removed' | 'unchanged' = 'unchanged';

        if (action === 'add' || (action === 'toggle' && !exists)) {
          if (!exists) {
            nextShortlist.push(vehicleId);
            performed = 'added';
          }
        } else if (action === 'remove' || (action === 'toggle' && exists)) {
          if (exists) {
            nextShortlist = nextShortlist.filter((id) => id !== vehicleId);
            performed = 'removed';
          }
        }

        const nextState: SessionUIState = {
          ...currentState,
          shortlistIds: nextShortlist,
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: {
            vehicleId: vehicle.id,
            vehicleTitle: `${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.trim}`,
            actionPerformed: performed,
            shortlistCount: nextShortlist.length,
            shortlistIds: nextShortlist,
          },
        };
      }

      case 'go_back': {
        GoBackArgsSchema.parse(rawArgs ?? {});
        if (currentState.historyStack.length === 0) {
          const nextState: SessionUIState = {
            ...currentState,
            view: 'grid',
            lastUpdatedBy: source,
          };
          return {
            ok: true,
            uiState: nextState,
            payload: { returnedTo: 'grid', note: 'Already at the top of navigation history.' },
          };
        }
        const prev = currentState.historyStack[currentState.historyStack.length - 1];
        const nextState: SessionUIState = {
          ...currentState,
          ...prev,
          historyStack: currentState.historyStack.slice(0, -1),
          lastUpdatedBy: source,
        };
        return {
          ok: true,
          uiState: nextState,
          payload: {
            returnedToView: nextState.view,
            selectedVehicleId: nextState.selectedVehicleId,
            displayedCount: nextState.displayedIds.length,
          },
        };
      }

      default:
        return {
          ok: false,
          uiState: currentState,
          payload: { error: `Unknown tool "${name}".` },
        };
    }
  } catch (err) {
    return {
      ok: false,
      uiState: currentState,
      payload: {
        error: err instanceof Error ? err.message : 'Invalid tool arguments',
      },
    };
  }
}
