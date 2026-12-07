import fs from 'node:fs/promises';
import path from 'node:path';
import type { VehicleImage } from '../shared/schemas.js';

const USER_AGENT = 'AutoConsultUK-PoC/1.0 (take-home-assignment; respectful-rate-limited)';

export interface ImageCatalogEntry extends VehicleImage {
  key: string;
  query: string;
}

const ALLOWED_LICENSE_PATTERNS = [
  /cc0/i,
  /cc[\s-]*by/i,
  /public domain/i,
  /pd-/i,
  /attribution/i,
];

const DISALLOWED_LICENSE_PATTERNS = [
  /fair use/i,
  /non-commercial/i,
  /\bnc\b/i,
  /\bnd\b/i,
  /copyrighted/i,
];

function stripHtml(input: string): string {
  return input.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function isAcceptableLicense(licenseShort: string): boolean {
  if (!licenseShort) return false;
  if (DISALLOWED_LICENSE_PATTERNS.some((p) => p.test(licenseShort))) return false;
  return ALLOWED_LICENSE_PATTERNS.some((p) => p.test(licenseShort));
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function searchWikimediaImage(
  query: string,
  representative: boolean,
  isExterior: boolean
): Promise<Omit<ImageCatalogEntry, 'key' | 'query'> | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6', // File:
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: '8',
    prop: 'imageinfo',
    iiprop: 'url|mime|extmetadata',
    iiurlwidth: '960',
  });

  const apiUrl = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
  let res: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(apiUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (res.status === 429 || res.status === 503) {
      const waitMs = 4000 * Math.pow(2, attempt);
      console.warn(`  [429] Rate-limited on "${query}", backing off ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    throw new Error(`Wikimedia API HTTP ${res?.status ?? 'ERR'} for query "${query}"`);
  }

  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            mime?: string;
            extmetadata?: {
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
              LicenseUrl?: { value?: string };
            };
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {});
  for (const page of pages) {
    if (isExterior && /(innenraum|interior|interieur|cockpit|dashboard|engine|wheel|badge|logo|police|timeline|speedometer|development mule)/i.test(page.title)) {
      continue;
    }
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = info.mime ?? '';
    if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png') && !mime.startsWith('image/webp')) {
      continue;
    }

    const license = stripHtml(info.extmetadata?.LicenseShortName?.value ?? '');
    if (!isAcceptableLicense(license)) continue;

    const thumbUrl = info.thumburl || info.url;
    const url = info.url || thumbUrl;
    const sourceUrl = info.descriptionurl;
    if (!url || !thumbUrl || !sourceUrl) continue;

    // Verify thumbnail URL is actually reachable and returns image/*
    try {
      const headRes = await fetch(thumbUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!headRes.ok) continue;
      const contentType = headRes.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) continue;
    } catch {
      continue;
    }

    const author = stripHtml(info.extmetadata?.Artist?.value ?? 'Wikimedia Commons contributor');
    const licenseUrl = info.extmetadata?.LicenseUrl?.value ?? 'https://creativecommons.org/licenses/';

    return {
      url,
      thumbUrl,
      title: page.title.replace(/^File:/, ''),
      author: author.slice(0, 120) || 'Wikimedia Commons contributor',
      license,
      licenseUrl,
      sourceUrl,
      representative,
    };
  }

  return null;
}

// Curated queries covering all UK models and representative interiors
const EXTERIOR_TARGETS: Array<{ key: string; query: string }> = [
  { key: 'Volkswagen Golf', query: 'Volkswagen Golf VIII front' },
  { key: 'Volkswagen ID.3', query: 'Volkswagen ID.3 front' },
  { key: 'Volkswagen Tiguan', query: 'Volkswagen Tiguan II front' },
  { key: 'Volkswagen Touran', query: 'Volkswagen Touran II front' },
  { key: 'Ford Fiesta', query: 'Ford Fiesta 2019 front' },
  { key: 'Ford Puma', query: 'Ford Puma 2020 front' },
  { key: 'Ford Focus', query: 'Ford Focus Mk4 front' },
  { key: 'Vauxhall Corsa', query: 'Opel Corsa F front' },
  { key: 'Vauxhall Mokka', query: 'Opel Mokka B front' },
  { key: 'Nissan Qashqai', query: 'Nissan Qashqai J12 front' },
  { key: 'Nissan Leaf', query: 'Nissan Leaf ZE1 front' },
  { key: 'Kia Sportage', query: 'Kia Sportage NQ5 front' },
  { key: 'Kia Niro', query: 'Kia Niro SG2 front' },
  { key: 'Kia Sorento', query: 'Kia Sorento MQ4 front' },
  { key: 'Hyundai Tucson', query: 'Hyundai Tucson NX4 front' },
  { key: 'Hyundai Kona', query: 'Hyundai Kona SX2 front' },
  { key: 'Toyota Yaris', query: 'Toyota Yaris XP210 front' },
  { key: 'Toyota Corolla', query: 'Toyota Corolla E210 front' },
  { key: 'Toyota RAV4', query: 'Toyota RAV4 XA50 front' },
  { key: 'Tesla Model 3', query: 'Tesla Model 3 front' },
  { key: 'Tesla Model Y', query: 'Tesla Model Y front' },
  { key: 'MG MG4', query: 'MG4 EV front' },
  { key: 'BMW 3 Series', query: 'BMW G20 3 Series front' },
  { key: 'Audi A3', query: 'Audi A3 8Y front' },
  { key: 'Mercedes-Benz A-Class', query: '2018 Mercedes-Benz A-Class W177' },
  { key: 'Skoda Octavia', query: 'Skoda Octavia IV front' },
  { key: 'Volvo XC40', query: 'Volvo XC40 front' },
  { key: 'Peugeot 2008', query: '2020 Peugeot 2008 GT' },
  { key: 'MINI Hatch', query: 'Mini Cooper F56 front' },
  { key: 'Honda Civic', query: '2022 Honda Civic Hatchback' },
  { key: 'Mazda CX-5', query: 'Mazda CX-5 KF front' },
  { key: 'Dacia Duster', query: '2021 Dacia Duster Prestige' },
  { key: 'Renault Clio', query: '2020 Renault Clio V' },
  { key: 'Land Rover Range Rover Evoque', query: '2020 Range Rover Evoque' },
];

const INTERIOR_TARGETS: Array<{ key: string; query: string }> = [
  { key: 'interior_ev', query: 'Tesla Model 3 interior' },
  { key: 'interior_suv', query: 'Volvo XC40 interior' },
  { key: 'interior_hatch', query: 'Opel Corsa F Innenraum' },
  { key: 'interior_saloon', query: 'BMW G20 interior' },
  { key: 'interior_hybrid', query: 'Toyota Corolla interior' },
];

export async function runFetchImages() {
  const dataDir = path.resolve(process.cwd(), 'data');
  await fs.mkdir(dataDir, { recursive: true });

  const catalogPath = path.join(dataDir, 'image_catalog.json');
  let catalog: Record<string, ImageCatalogEntry> = {};
  try {
    catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'));
    // Remove accidental interior or mismatched images
    for (const k of [
      'Vauxhall Corsa',
      'Mercedes-Benz A-Class',
      'Peugeot 2008',
      'Dacia Duster',
      'Renault Clio',
      'Land Rover Range Rover Evoque',
    ]) {
      if (
        catalog[k] &&
        /(innenraum|timeline|406|police|storia|mule)/i.test(catalog[k].title)
      ) {
        delete catalog[k];
      }
    }
  } catch {
    catalog = {};
  }

  const failures: string[] = [];
  const allTargets = [
    ...EXTERIOR_TARGETS.map((t) => ({ ...t, isExterior: true })),
    ...INTERIOR_TARGETS.map((t) => ({ ...t, isExterior: false })),
  ];

  console.log(`Fetching missing images from ${allTargets.length} targets on Wikimedia Commons...`);

  for (const target of allTargets) {
    if (catalog[target.key]) {
      console.log(`  [CACHE] ${target.key} -> ${catalog[target.key].title}`);
      continue;
    }
    try {
      const img = await searchWikimediaImage(target.query, true, target.isExterior);
      if (img) {
        catalog[target.key] = { key: target.key, query: target.query, ...img };
        console.log(`  [OK] ${target.key} -> ${img.license} (${img.title})`);
      } else {
        failures.push(target.key);
        console.warn(`  [MISS] ${target.key} (${target.query})`);
      }
    } catch (err) {
      failures.push(target.key);
      console.error(`  [ERR] ${target.key}:`, err);
    }
    await sleep(1400);
  }

  await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');

  const attributions = Object.values(catalog).map((entry) => ({
    key: entry.key,
    title: entry.title,
    author: entry.author,
    license: entry.license,
    licenseUrl: entry.licenseUrl,
    sourceUrl: entry.sourceUrl,
    imageUrl: entry.thumbUrl,
    representative: entry.representative,
  }));

  const attrPath = path.join(dataDir, 'attributions.json');
  await fs.writeFile(attrPath, JSON.stringify(attributions, null, 2), 'utf8');

  console.log(`\nSaved ${Object.keys(catalog).length} verified images to ${catalogPath}`);
  console.log(`Saved attributions to ${attrPath}`);
  if (failures.length > 0) {
    console.warn(`Missed ${failures.length} queries:`, failures.join(', '));
  }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('fetch-images.ts')) {
  runFetchImages().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
