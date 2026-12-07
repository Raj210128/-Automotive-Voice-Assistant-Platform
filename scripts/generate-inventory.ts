import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Mistral } from '@mistralai/mistralai';
import { z } from 'zod';
import {
  VehicleSchema,
  type Vehicle,
  type FuelType,
  type Transmission,
  type BodyType,
  type VehicleImage,
} from '../shared/schemas.js';
import type { ImageCatalogEntry } from './fetch-images.js';

const SEED = 20261207;
const TARGET_COUNT = 200;
const BATCH_SIZE = 10;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ModelBlueprint {
  make: string;
  model: string;
  bodyType: BodyType;
  allowedFuels: FuelType[];
  allowedTransmissions: Transmission[];
  trims: string[];
  seats: number;
  bootSpaceLitres: number;
  basePriceGbp: number; // ~2022 average retail
  bhpRange: [number, number];
  insuranceRange: [number, number];
  interiorKey: string;
}

const BLUEPRINTS: ModelBlueprint[] = [
  {
    make: 'Volkswagen',
    model: 'Golf',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Life', 'Style', 'R-Line', 'GTI', 'GTE'],
    seats: 5,
    bootSpaceLitres: 381,
    basePriceGbp: 18500,
    bhpRange: [110, 245],
    insuranceRange: [14, 29],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Volkswagen',
    model: 'ID.3',
    bodyType: 'Hatchback',
    allowedFuels: ['Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['Life', 'Pro Performance', 'Style', 'GTX'],
    seats: 5,
    bootSpaceLitres: 385,
    basePriceGbp: 20500,
    bhpRange: [145, 204],
    insuranceRange: [21, 28],
    interiorKey: 'interior_ev',
  },
  {
    make: 'Volkswagen',
    model: 'Tiguan',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Life', 'Elegance', 'R-Line'],
    seats: 5,
    bootSpaceLitres: 615,
    basePriceGbp: 24500,
    bhpRange: [130, 245],
    insuranceRange: [17, 29],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Ford',
    model: 'Fiesta',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Trend', 'Titanium', 'ST-Line', 'ST-Line X'],
    seats: 5,
    bootSpaceLitres: 292,
    basePriceGbp: 12200,
    bhpRange: [75, 155],
    insuranceRange: [6, 17],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Ford',
    model: 'Puma',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Titanium', 'ST-Line', 'ST-Line X', 'Vignale'],
    seats: 5,
    bootSpaceLitres: 456,
    basePriceGbp: 17400,
    bhpRange: [125, 170],
    insuranceRange: [12, 20],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Ford',
    model: 'Focus',
    bodyType: 'Estate',
    allowedFuels: ['Petrol', 'Diesel'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Titanium', 'ST-Line', 'Active X'],
    seats: 5,
    bootSpaceLitres: 608,
    basePriceGbp: 15800,
    bhpRange: [120, 155],
    insuranceRange: [12, 19],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Vauxhall',
    model: 'Corsa',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Electric'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Design', 'GS', 'Ultimate'],
    seats: 5,
    bootSpaceLitres: 309,
    basePriceGbp: 12900,
    bhpRange: [75, 136],
    insuranceRange: [8, 22],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Vauxhall',
    model: 'Mokka',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Electric'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Design', 'GS', 'Ultimate'],
    seats: 5,
    bootSpaceLitres: 350,
    basePriceGbp: 16900,
    bhpRange: [100, 136],
    insuranceRange: [13, 24],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Nissan',
    model: 'Qashqai',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Acenta Premium', 'N-Connecta', 'Tekna', 'Tekna+'],
    seats: 5,
    bootSpaceLitres: 504,
    basePriceGbp: 20400,
    bhpRange: [140, 190],
    insuranceRange: [13, 22],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Nissan',
    model: 'Leaf',
    bodyType: 'Hatchback',
    allowedFuels: ['Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['Acenta', 'N-Connecta', 'Tekna'],
    seats: 5,
    bootSpaceLitres: 435,
    basePriceGbp: 13800,
    bhpRange: [150, 217],
    insuranceRange: [21, 26],
    interiorKey: 'interior_ev',
  },
  {
    make: 'Kia',
    model: 'Sportage',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['2', '3', 'GT-Line', 'GT-Line S'],
    seats: 5,
    bootSpaceLitres: 591,
    basePriceGbp: 23500,
    bhpRange: [148, 261],
    insuranceRange: [17, 26],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Kia',
    model: 'Niro',
    bodyType: 'SUV',
    allowedFuels: ['Hybrid', 'Plug-in Hybrid', 'Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['2', '3', '4'],
    seats: 5,
    bootSpaceLitres: 475,
    basePriceGbp: 21800,
    bhpRange: [139, 204],
    insuranceRange: [20, 29],
    interiorKey: 'interior_ev',
  },
  {
    make: 'Hyundai',
    model: 'Tucson',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['SE Connect', 'Premium', 'Ultimate', 'N Line'],
    seats: 5,
    bootSpaceLitres: 620,
    basePriceGbp: 22900,
    bhpRange: [150, 265],
    insuranceRange: [15, 25],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Hyundai',
    model: 'Kona',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid', 'Electric'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['SE Connect', 'Premium', 'Ultimate'],
    seats: 5,
    bootSpaceLitres: 466,
    basePriceGbp: 19400,
    bhpRange: [120, 204],
    insuranceRange: [13, 26],
    interiorKey: 'interior_ev',
  },
  {
    make: 'Toyota',
    model: 'Yaris',
    bodyType: 'Hatchback',
    allowedFuels: ['Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['Icon', 'Design', 'Excel', 'GR Sport'],
    seats: 5,
    bootSpaceLitres: 286,
    basePriceGbp: 16200,
    bhpRange: [114, 130],
    insuranceRange: [13, 16],
    interiorKey: 'interior_hybrid',
  },
  {
    make: 'Toyota',
    model: 'Corolla',
    bodyType: 'Hatchback',
    allowedFuels: ['Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['Icon', 'Design', 'Excel', 'GR Sport'],
    seats: 5,
    bootSpaceLitres: 361,
    basePriceGbp: 18900,
    bhpRange: [122, 196],
    insuranceRange: [14, 21],
    interiorKey: 'interior_hybrid',
  },
  {
    make: 'Toyota',
    model: 'RAV4',
    bodyType: 'SUV',
    allowedFuels: ['Hybrid', 'Plug-in Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['Icon', 'Design', 'Excel', 'Dynamic'],
    seats: 5,
    bootSpaceLitres: 580,
    basePriceGbp: 26800,
    bhpRange: [218, 306],
    insuranceRange: [25, 34],
    interiorKey: 'interior_hybrid',
  },
  {
    make: 'Tesla',
    model: 'Model 3',
    bodyType: 'Saloon',
    allowedFuels: ['Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['RWD', 'Long Range AWD', 'Performance'],
    seats: 5,
    bootSpaceLitres: 561,
    basePriceGbp: 23900,
    bhpRange: [283, 450],
    insuranceRange: [44, 50],
    interiorKey: 'interior_ev',
  },
  {
    make: 'Tesla',
    model: 'Model Y',
    bodyType: 'SUV',
    allowedFuels: ['Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['RWD', 'Long Range AWD', 'Performance'],
    seats: 5,
    bootSpaceLitres: 854,
    basePriceGbp: 29500,
    bhpRange: [295, 450],
    insuranceRange: [46, 50],
    interiorKey: 'interior_ev',
  },
  {
    make: 'MG',
    model: 'MG4',
    bodyType: 'Hatchback',
    allowedFuels: ['Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['SE Standard Range', 'SE Long Range', 'Trophy Long Range'],
    seats: 5,
    bootSpaceLitres: 363,
    basePriceGbp: 17900,
    bhpRange: [168, 201],
    insuranceRange: [27, 31],
    interiorKey: 'interior_ev',
  },
  {
    make: 'BMW',
    model: '3 Series',
    bodyType: 'Saloon',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['SE Pro', 'Sport', 'M Sport'],
    seats: 5,
    bootSpaceLitres: 480,
    basePriceGbp: 24900,
    bhpRange: [184, 292],
    insuranceRange: [24, 34],
    interiorKey: 'interior_saloon',
  },
  {
    make: 'Audi',
    model: 'A3',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Technik', 'Sport', 'S line', 'Black Edition'],
    seats: 5,
    bootSpaceLitres: 380,
    basePriceGbp: 20900,
    bhpRange: [110, 204],
    insuranceRange: [15, 25],
    interiorKey: 'interior_saloon',
  },
  {
    make: 'Mercedes-Benz',
    model: 'A-Class',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['Sport', 'AMG Line', 'AMG Line Executive'],
    seats: 5,
    bootSpaceLitres: 370,
    basePriceGbp: 21400,
    bhpRange: [136, 218],
    insuranceRange: [19, 28],
    interiorKey: 'interior_saloon',
  },
  {
    make: 'Skoda',
    model: 'Octavia',
    bodyType: 'Estate',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['SE', 'SE L', 'vRS'],
    seats: 5,
    bootSpaceLitres: 640,
    basePriceGbp: 18400,
    bhpRange: [115, 245],
    insuranceRange: [13, 28],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Volvo',
    model: 'XC40',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Hybrid', 'Plug-in Hybrid', 'Electric'],
    allowedTransmissions: ['Automatic'],
    trims: ['Core', 'Plus', 'Ultimate', 'R-Design'],
    seats: 5,
    bootSpaceLitres: 452,
    basePriceGbp: 25400,
    bhpRange: [163, 262],
    insuranceRange: [21, 32],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Peugeot',
    model: '2008',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Diesel', 'Electric'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Active', 'Allure', 'GT'],
    seats: 5,
    bootSpaceLitres: 434,
    basePriceGbp: 16800,
    bhpRange: [100, 156],
    insuranceRange: [13, 26],
    interiorKey: 'interior_suv',
  },
  {
    make: 'MINI',
    model: 'Hatch',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Electric'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Classic', 'Sport', 'Exclusive', 'Level 2'],
    seats: 4,
    bootSpaceLitres: 211,
    basePriceGbp: 15900,
    bhpRange: [102, 184],
    insuranceRange: [14, 24],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Honda',
    model: 'Civic',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Elegance', 'Sport', 'Advance'],
    seats: 5,
    bootSpaceLitres: 410,
    basePriceGbp: 21900,
    bhpRange: [126, 184],
    insuranceRange: [16, 28],
    interiorKey: 'interior_hybrid',
  },
  {
    make: 'Mazda',
    model: 'CX-5',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Diesel'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['SE-L', 'Sport', 'GT Sport'],
    seats: 5,
    bootSpaceLitres: 522,
    basePriceGbp: 21200,
    bhpRange: [150, 194],
    insuranceRange: [16, 24],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Dacia',
    model: 'Duster',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Diesel'],
    allowedTransmissions: ['Manual'],
    trims: ['Essential', 'Expression', 'Journey'],
    seats: 5,
    bootSpaceLitres: 445,
    basePriceGbp: 13400,
    bhpRange: [90, 150],
    insuranceRange: [10, 16],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Renault',
    model: 'Clio',
    bodyType: 'Hatchback',
    allowedFuels: ['Petrol', 'Hybrid'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['Evolution', 'Techno', 'Esprit Alpine'],
    seats: 5,
    bootSpaceLitres: 391,
    basePriceGbp: 14100,
    bhpRange: [90, 145],
    insuranceRange: [8, 16],
    interiorKey: 'interior_hatch',
  },
  {
    make: 'Land Rover',
    model: 'Range Rover Evoque',
    bodyType: 'SUV',
    allowedFuels: ['Petrol', 'Diesel', 'Plug-in Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['S', 'SE', 'Dynamic SE', 'Autobiography'],
    seats: 5,
    bootSpaceLitres: 472,
    basePriceGbp: 29800,
    bhpRange: [163, 309],
    insuranceRange: [27, 40],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Kia',
    model: 'Sorento',
    bodyType: 'SUV',
    allowedFuels: ['Diesel', 'Hybrid', 'Plug-in Hybrid'],
    allowedTransmissions: ['Automatic'],
    trims: ['2', '3', '4'],
    seats: 7,
    bootSpaceLitres: 616,
    basePriceGbp: 31500,
    bhpRange: [199, 261],
    insuranceRange: [26, 33],
    interiorKey: 'interior_suv',
  },
  {
    make: 'Volkswagen',
    model: 'Touran',
    bodyType: 'MPV',
    allowedFuels: ['Petrol', 'Diesel'],
    allowedTransmissions: ['Manual', 'Automatic'],
    trims: ['SE', 'SEL', 'R-Line'],
    seats: 7,
    bootSpaceLitres: 743,
    basePriceGbp: 21500,
    bhpRange: [115, 150],
    insuranceRange: [14, 19],
    interiorKey: 'interior_suv',
  },
];

interface SeedSlot {
  id: string;
  make: string;
  model: string;
  trim: string;
  year: number;
  fuel: FuelType;
  transmission: Transmission;
  bodyType: BodyType;
  seats: number;
  bootSpaceLitres: number;
  suggestedPriceGbp: number;
  suggestedMileage: number;
  bhpRange: [number, number];
  insuranceRange: [number, number];
  interiorKey: string;
}

function buildSeededSlots(count: number, seed: number): SeedSlot[] {
  const rand = mulberry32(seed);
  const slots: SeedSlot[] = [];

  for (let i = 0; i < count; i++) {
    const bp = BLUEPRINTS[i % BLUEPRINTS.length];
    const fuel = bp.allowedFuels[Math.floor(rand() * bp.allowedFuels.length)];
    let transmission: Transmission =
      bp.allowedTransmissions[Math.floor(rand() * bp.allowedTransmissions.length)];
    if (fuel === 'Electric' || fuel === 'Hybrid' || fuel === 'Plug-in Hybrid') {
      transmission = 'Automatic';
    }
    const trim = bp.trims[Math.floor(rand() * bp.trims.length)];
    const year = 2019 + Math.floor(rand() * 6); // 2019-2024
    const age = 2026 - year;
    const annualMiles = 5500 + Math.floor(rand() * 6500);
    const suggestedMileage = Math.max(2500, Math.round((age * annualMiles) / 100) * 100);

    // Depreciate price roughly realistically by year & mileage
    const yearFactor = Math.pow(0.91, Math.max(0, 2023 - year)) * (year >= 2024 ? 1.12 : 1);
    const trimFactor = 0.94 + (bp.trims.indexOf(trim) / Math.max(1, bp.trims.length)) * 0.14;
    const mileagePenalty = Math.max(0.75, 1 - (suggestedMileage - 20000) / 220000);
    const suggestedPriceGbp =
      Math.round((bp.basePriceGbp * yearFactor * trimFactor * mileagePenalty) / 50) * 50 - 5;

    slots.push({
      id: `car-${String(i + 1).padStart(3, '0')}`,
      make: bp.make,
      model: bp.model,
      trim,
      year,
      fuel,
      transmission,
      bodyType: bp.bodyType,
      seats: bp.seats,
      bootSpaceLitres: bp.bootSpaceLitres,
      suggestedPriceGbp: Math.max(6995, suggestedPriceGbp),
      suggestedMileage,
      bhpRange: bp.bhpRange,
      insuranceRange: bp.insuranceRange,
      interiorKey: bp.interiorKey,
    });
  }

  return slots;
}

const RawBatchItemSchema = z.object({
  id: z.string(),
  make: z.string(),
  model: z.string(),
  trim: z.string(),
  year: z.number().int(),
  price: z.number().int(),
  monthlyFinance: z.number().int(),
  mileage: z.number().int(),
  fuel: z.enum(['Petrol', 'Diesel', 'Hybrid', 'Plug-in Hybrid', 'Electric']),
  transmission: z.enum(['Manual', 'Automatic']),
  bodyType: z.enum(['Hatchback', 'SUV', 'Saloon', 'Estate', 'MPV', 'Coupe']),
  seats: z.number().int(),
  bootSpaceLitres: z.number().int(),
  mpgOrEvRange: z.object({
    value: z.number(),
    unit: z.enum(['MPG', 'miles']),
    label: z.string(),
  }),
  powerBhp: z.number().int(),
  insuranceGroup: z.number().int(),
  colour: z.string(),
  features: z.array(z.string()),
  owners: z.number().int(),
});

const RawBatchResponseSchema = z.object({
  vehicles: z.array(RawBatchItemSchema),
});

function pickImagesForSlot(
  slot: SeedSlot,
  catalog: Record<string, ImageCatalogEntry>
): { exterior: VehicleImage; interior: VehicleImage } {
  const keyExact = `${slot.make} ${slot.model}`;
  const fallbackExt = Object.values(catalog).find((c) => !c.key.startsWith('interior_'));
  const extEntry = catalog[keyExact] ?? fallbackExt;
  const intEntry = catalog[slot.interiorKey] ?? catalog['interior_hatch'] ?? extEntry;

  if (!extEntry || !intEntry) {
    throw new Error(
      'Image catalog is empty or missing entries. Run `npm run fetch:images` first.'
    );
  }

  const toVehicleImage = (e: ImageCatalogEntry): VehicleImage => ({
    url: e.url,
    thumbUrl: e.thumbUrl,
    title: e.title,
    author: e.author,
    license: e.license,
    licenseUrl: e.licenseUrl,
    sourceUrl: e.sourceUrl,
    representative: true,
  });

  return {
    exterior: toVehicleImage(extEntry),
    interior: toVehicleImage(intEntry),
  };
}

async function generateBatch(
  client: Mistral,
  modelId: string,
  slots: SeedSlot[],
  batchIndex: number
): Promise<Array<z.infer<typeof RawBatchItemSchema>>> {
  const prompt = `Generate realistic UK used-car retail listings (Big Motoring World / Motorpoint style) for each of the following ${slots.length} vehicle slots.
Keep the exact id, make, model, trim, year, fuel, transmission, bodyType, seats, and bootSpaceLitres from each slot.
Populate:
- price: integer GBP cash price near slot.suggestedPriceGbp (ending in 95 or 99)
- monthlyFinance: integer GBP monthly PCP/HP estimate (~price/58 to price/65)
- mileage: integer UK miles near slot.suggestedMileage (e.g. 24500, NEVER in thousands like 24)
- powerBhp: integer BHP within slot.bhpRange
- insuranceGroup: integer UK ABI group (1-50) within slot.insuranceRange
- colour: realistic UK paint colour name (e.g. "Glacier White", "Nardo Grey", "Magnetic Blue")
- features: 5 to 6 realistic UK features (e.g. "Apple CarPlay", "Rear Parking Sensors", "Adaptive Cruise Control", "Heated Front Seats", "DAB Digital Radio", "Sat Nav")
- owners: integer 1 to 3
- mpgOrEvRange:
  - ONLY if fuel === "Electric": unit MUST be "miles" (value 140-360, label e.g. "265 mi WLTP").
  - For Petrol, Diesel, Hybrid, AND Plug-in Hybrid: unit MUST be "MPG" (value 36-75 or 120-210 for Plug-in Hybrid, label e.g. "51.4 MPG" or "156.9 MPG").

Slots:
${JSON.stringify(slots, null, 2)}`;

  const response = await client.chat.parse({
    model: modelId,
    temperature: 0.3,
    randomSeed: SEED + batchIndex,
    responseFormat: RawBatchResponseSchema,
    messages: [
      {
        role: 'system',
        content:
          'You are a structured UK automotive inventory data generator. Return JSON strictly matching the schema.',
      },
      { role: 'user', content: prompt },
    ],
  });

  const parsed = response.choices?.[0]?.message?.parsed;
  if (!parsed) {
    throw new Error('Structured parse returned empty result');
  }
  return parsed.vehicles;
}

export async function runGenerateInventory() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    console.error(
      'ERROR: MISTRAL_API_KEY is not set in .env or environment. Add MISTRAL_API_KEY before running inventory generation.'
    );
    process.exit(1);
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  const catalogPath = path.join(dataDir, 'image_catalog.json');
  let catalog: Record<string, ImageCatalogEntry>;
  try {
    catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'));
  } catch {
    console.error(
      `Missing ${catalogPath}. Run "npm run fetch:images" first so every vehicle gets verified Wikimedia images.`
    );
    process.exit(1);
  }

  const modelId = process.env.MISTRAL_DATA_MODEL || 'ministral-8b-latest';
  const client = new Mistral({ apiKey });
  const slots = buildSeededSlots(TARGET_COUNT, SEED);
  const batches: SeedSlot[][] = [];
  for (let start = 0; start < slots.length; start += BATCH_SIZE) {
    batches.push(slots.slice(start, start + BATCH_SIZE));
  }

  console.log(
    `Generating ${TARGET_COUNT} UK vehicles using ${modelId} (seed=${SEED}, ${batches.length} batches)...`
  );

  const results: Vehicle[][] = new Array(batches.length);
  let nextIdx = 0;
  const concurrency = 4;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= batches.length) break;
      const batchSlots = batches[idx];
      const batchNum = idx + 1;
      let attempt = 0;
      let batchSuccess = false;

      while (attempt < 3 && !batchSuccess) {
        attempt++;
        try {
          const rawItems = await generateBatch(client, modelId, batchSlots, batchNum * 10 + attempt);
          const byId = new Map(rawItems.map((item) => [item.id, item]));
          const batchValid: Vehicle[] = [];

          for (const slot of batchSlots) {
            const item = byId.get(slot.id);
            if (!item) {
              throw new Error(`Missing slot ${slot.id} in model output`);
            }
            const images = pickImagesForSlot(slot, catalog);

            // Normalize occasional LLM unit/scale slips while preserving strict schema validation
            const fixedMileage =
              item.mileage >= 500
                ? Math.min(150000, item.mileage)
                : slot.suggestedMileage;

            let fixedMpgOrEv = item.mpgOrEvRange;
            if (slot.fuel === 'Electric' && fixedMpgOrEv.unit !== 'miles') {
              fixedMpgOrEv = { value: 245, unit: 'miles', label: '245 mi WLTP' };
            } else if (slot.fuel !== 'Electric' && fixedMpgOrEv.unit !== 'MPG') {
              const mpgVal = slot.fuel === 'Plug-in Hybrid' ? 148.7 : 49.6;
              fixedMpgOrEv = { value: mpgVal, unit: 'MPG', label: `${mpgVal} MPG` };
            }

            const fixedPrice = Math.max(4500, item.price);
            const fixedMonthly =
              item.monthlyFinance >= 70 ? item.monthlyFinance : Math.round(fixedPrice / 60);

            const candidate: Vehicle = {
              ...item,
              make: slot.make,
              model: slot.model,
              trim: slot.trim,
              year: slot.year,
              fuel: slot.fuel,
              transmission: slot.transmission,
              bodyType: slot.bodyType,
              seats: slot.seats,
              bootSpaceLitres: slot.bootSpaceLitres,
              price: fixedPrice,
              monthlyFinance: fixedMonthly,
              mileage: fixedMileage,
              mpgOrEvRange: fixedMpgOrEv,
              powerBhp: Math.min(800, Math.max(60, item.powerBhp)),
              insuranceGroup: Math.min(50, Math.max(1, item.insuranceGroup)),
              owners: Math.min(5, Math.max(1, item.owners)),
              images,
            };
            const checked = VehicleSchema.parse(candidate);
            batchValid.push(checked);
          }

          results[idx] = batchValid;
          batchSuccess = true;
          console.log(`  [Batch ${batchNum}/${batches.length}] Validated ${batchValid.length} vehicles`);
        } catch (err) {
          console.warn(`  [Batch ${batchNum} attempt ${attempt}] Failed validation:`, err);
          if (attempt >= 3) {
            throw new Error(`Batch ${batchNum} failed after 3 attempts`);
          }
        }
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const validatedVehicles = results.flat();

  const outPath = path.join(dataDir, 'vehicles.json');
  await fs.writeFile(outPath, JSON.stringify(validatedVehicles, null, 2), 'utf8');
  console.log(`\nSuccessfully generated and validated ${validatedVehicles.length} vehicles -> ${outPath}`);
}

if (
  import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('generate-inventory.ts')
) {
  runGenerateInventory().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
