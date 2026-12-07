import { z } from 'zod';

export const FuelTypeSchema = z.enum([
  'Petrol',
  'Diesel',
  'Hybrid',
  'Plug-in Hybrid',
  'Electric',
]);
export type FuelType = z.infer<typeof FuelTypeSchema>;

export const TransmissionSchema = z.enum(['Manual', 'Automatic']);
export type Transmission = z.infer<typeof TransmissionSchema>;

export const BodyTypeSchema = z.enum([
  'Hatchback',
  'SUV',
  'Saloon',
  'Estate',
  'MPV',
  'Coupe',
]);
export type BodyType = z.infer<typeof BodyTypeSchema>;

export const VehicleImageSchema = z.object({
  url: z.string().url(),
  thumbUrl: z.string().url(),
  title: z.string(),
  author: z.string(),
  license: z.string(),
  licenseUrl: z.string(),
  sourceUrl: z.string().url(),
  representative: z.boolean(),
});
export type VehicleImage = z.infer<typeof VehicleImageSchema>;

export const EfficiencyMetricSchema = z.object({
  value: z.number().positive(),
  unit: z.enum(['MPG', 'miles']),
  label: z.string(),
});

export const VehicleSchema = z
  .object({
    id: z.string().min(1),
    make: z.string().min(1),
    model: z.string().min(1),
    trim: z.string().min(1),
    year: z.number().int().min(2016).max(2026),
    price: z.number().int().min(4000).max(120000),
    monthlyFinance: z.number().int().min(70).max(2500),
    mileage: z.number().int().min(100).max(160000),
    fuel: FuelTypeSchema,
    transmission: TransmissionSchema,
    bodyType: BodyTypeSchema,
    seats: z.number().int().min(2).max(7),
    bootSpaceLitres: z.number().int().min(120).max(1200),
    mpgOrEvRange: EfficiencyMetricSchema,
    powerBhp: z.number().int().min(60).max(800),
    insuranceGroup: z.number().int().min(1).max(50),
    colour: z.string().min(1),
    features: z.array(z.string().min(1)).min(3).max(12),
    owners: z.number().int().min(1).max(5),
    images: z.object({
      exterior: VehicleImageSchema,
      interior: VehicleImageSchema,
    }),
  })
  .superRefine((v, ctx) => {
    if (v.fuel === 'Electric') {
      if (v.transmission !== 'Automatic') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${v.make} ${v.model}: Electric vehicles must be Automatic`,
        });
      }
      if (v.mpgOrEvRange.unit !== 'miles') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${v.make} ${v.model}: Electric vehicles must report EV range in miles`,
        });
      }
    } else if (v.mpgOrEvRange.unit !== 'MPG') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${v.make} ${v.model}: Non-EV vehicles must report efficiency in MPG`,
      });
    }
    if (v.make === 'Tesla' && v.fuel !== 'Electric') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Tesla vehicles must be Electric',
      });
    }
    if ((v.fuel === 'Hybrid' || v.fuel === 'Plug-in Hybrid') && v.transmission !== 'Automatic') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${v.make} ${v.model}: Hybrids in UK retail stock should be Automatic`,
      });
    }
  });

export type Vehicle = z.infer<typeof VehicleSchema>;

export const SortBySchema = z.enum([
  'relevance',
  'price_asc',
  'price_desc',
  'mileage_asc',
  'year_desc',
  'monthly_asc',
]);
export type SortBy = z.infer<typeof SortBySchema>;

export const VehicleFiltersSchema = z.object({
  query: z.string().optional(),
  make: z.string().optional(),
  model: z.string().optional(),
  fuel: FuelTypeSchema.optional(),
  transmission: TransmissionSchema.optional(),
  bodyType: BodyTypeSchema.optional(),
  minPrice: z.number().int().nonnegative().optional(),
  maxPrice: z.number().int().positive().optional(),
  maxMonthlyFinance: z.number().int().positive().optional(),
  maxMileage: z.number().int().positive().optional(),
  minYear: z.number().int().min(2015).max(2026).optional(),
  minSeats: z.number().int().min(2).max(7).optional(),
  minBootSpaceLitres: z.number().int().positive().optional(),
  maxInsuranceGroup: z.number().int().min(1).max(50).optional(),
  colour: z.string().optional(),
  sortBy: SortBySchema.optional(),
});
export type VehicleFilters = z.infer<typeof VehicleFiltersSchema>;

export const ViewModeSchema = z.enum([
  'grid',
  'detail',
  'compare',
  'gallery',
  'shortlist',
]);
export type ViewMode = z.infer<typeof ViewModeSchema>;

export const GalleryTabSchema = z.enum(['exterior', 'interior']);
export type GalleryTab = z.infer<typeof GalleryTabSchema>;

export interface UIViewSnapshot {
  view: ViewMode;
  filters: VehicleFilters;
  displayedIds: string[];
  selectedVehicleId: string | null;
  compareIds: string[];
  galleryVehicleId: string | null;
  galleryTab: GalleryTab;
}

export interface SessionUIState extends UIViewSnapshot {
  shortlistIds: string[];
  historyStack: UIViewSnapshot[];
  lastUpdatedBy: 'voice' | 'text' | 'mouse' | 'init';
}

// ---------- Tool Argument Schemas ----------

export const SearchVehiclesArgsSchema = VehicleFiltersSchema.extend({
  limit: z.number().int().min(1).max(24).optional(),
});

export const UpdateFiltersArgsSchema = z.object({
  set: VehicleFiltersSchema.optional(),
  clearKeys: z
    .array(
      z.enum([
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
      ])
    )
    .optional(),
  clearAll: z.boolean().optional(),
});

export const ShowVehicleArgsSchema = z.object({
  vehicleId: z.string().min(1).describe('Exact vehicle ID from results or current UI state'),
});

export const CompareVehiclesArgsSchema = z.object({
  vehicleIds: z
    .array(z.string().min(1))
    .min(2)
    .max(3)
    .describe('2 or 3 vehicle IDs to compare side by side'),
});

export const OpenGalleryArgsSchema = z.object({
  vehicleId: z.string().min(1).describe('Vehicle ID whose photo gallery to open'),
  view: GalleryTabSchema.default('exterior'),
});

export const ShortlistVehicleArgsSchema = z.object({
  vehicleId: z.string().min(1),
  action: z.enum(['add', 'remove', 'toggle']).default('add'),
});

export const GoBackArgsSchema = z.object({});

export type ToolName =
  | 'search_vehicles'
  | 'update_filters'
  | 'show_vehicle'
  | 'compare_vehicles'
  | 'open_gallery'
  | 'shortlist_vehicle'
  | 'go_back';

// ---------- WebSocket / Shared Sync Protocol ----------

export type AgentStatus = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  final: boolean;
  timestamp: number;
  interrupted?: boolean;
  toolCalls?: string[];
}

export interface LatencyMetrics {
  turnId: string;
  speechEndMs?: number;
  sttFinalMs?: number;
  llmFirstTokenMs?: number;
  ttsFirstAudioMs?: number;
  endToFirstAudioMs?: number;
  totalTurnMs?: number;
}

export type ClientWsMessage =
  | { type: 'voice_start' }
  | { type: 'voice_stop' }
  | { type: 'audio_chunk'; audio: string } // base64 pcm_s16le 16kHz mono
  | { type: 'speech_end'; clientTs: number }
  | { type: 'text_turn'; text: string }
  | { type: 'ui_sync'; uiState: SessionUIState }
  | { type: 'barge_in'; playedMs: number; totalScheduledMs: number; turnId?: string }
  | { type: 'playback_done'; turnId: string }
  | { type: 'ping' };

export type ServerWsMessage =
  | { type: 'session_ready'; sessionId: string; uiState: SessionUIState; voiceEnabled: boolean }
  | { type: 'status'; status: AgentStatus }
  | { type: 'transcript_delta'; id: string; role: 'user' | 'assistant'; delta: string }
  | { type: 'transcript_final'; message: TranscriptMessage }
  | { type: 'transcript_truncated'; id: string; heardText: string }
  | { type: 'ui_state'; uiState: SessionUIState }
  | { type: 'tts_audio_start'; turnId: string; sampleRate: number }
  | { type: 'tts_audio_chunk'; turnId: string; audio: string } // base64 pcm_s16le
  | { type: 'tts_audio_end'; turnId: string }
  | { type: 'tts_stop'; turnId?: string }
  | { type: 'metrics'; metrics: LatencyMetrics }
  | { type: 'error'; code: string; message: string; retryable: boolean }
  | { type: 'pong' };
