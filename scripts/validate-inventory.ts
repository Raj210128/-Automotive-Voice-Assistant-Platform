import fs from 'node:fs/promises';
import path from 'node:path';
import { VehicleSchema, type Vehicle } from '../shared/schemas.js';

async function main() {
  const dataPath = path.resolve(process.cwd(), 'data', 'vehicles.json');
  const raw = JSON.parse(await fs.readFile(dataPath, 'utf8')) as unknown[];

  if (!Array.isArray(raw) || raw.length < 180) {
    throw new Error(`Expected ~200 vehicles, found ${Array.isArray(raw) ? raw.length : 'non-array'}`);
  }

  const ids = new Set<string>();
  const fuelCounts: Record<string, number> = {};
  const bodyCounts: Record<string, number> = {};
  const imageUrls = new Set<string>();

  for (const item of raw) {
    const v: Vehicle = VehicleSchema.parse(item);
    if (ids.has(v.id)) {
      throw new Error(`Duplicate vehicle id: ${v.id}`);
    }
    ids.add(v.id);
    fuelCounts[v.fuel] = (fuelCounts[v.fuel] ?? 0) + 1;
    bodyCounts[v.bodyType] = (bodyCounts[v.bodyType] ?? 0) + 1;
    imageUrls.add(v.images.exterior.thumbUrl);
    imageUrls.add(v.images.interior.thumbUrl);

    if (!v.images.exterior.representative || !v.images.interior.representative) {
      throw new Error(`Vehicle ${v.id} missing representative image label`);
    }
  }

  console.log(`Validated ${raw.length} vehicles against VehicleSchema.`);
  console.log('Fuel breakdown:', fuelCounts);
  console.log('Body type breakdown:', bodyCounts);
  console.log(`Unique image URLs to check: ${imageUrls.size}`);

  let broken = 0;
  for (const url of imageUrls) {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'AutoConsultUK-PoC/1.0' },
      });
      if (!res.ok) {
        console.error(`Broken image (${res.status}): ${url}`);
        broken++;
      }
    } catch (err) {
      console.error(`Failed image check: ${url}`, err);
      broken++;
    }
  }

  if (broken > 0) {
    throw new Error(`${broken} image URLs failed live link check`);
  }
  console.log('All image URLs returned 2xx OK!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
