import fs from 'node:fs/promises';
import path from 'node:path';
import {
  VehicleSchema,
  type Vehicle,
  type VehicleFilters,
} from '../shared/schemas.js';
import { filterAndSortVehicles } from '../shared/filter.js';

export class InventoryStore {
  private vehicles: Vehicle[] = [];
  private byId = new Map<string, Vehicle>();

  async load(filePath?: string): Promise<number> {
    const resolved =
      filePath ?? path.resolve(process.cwd(), 'data', 'vehicles.json');
    const raw = JSON.parse(await fs.readFile(resolved, 'utf8')) as unknown[];
    this.vehicles = raw.map((item) => VehicleSchema.parse(item));
    this.byId = new Map(this.vehicles.map((v) => [v.id, v]));
    return this.vehicles.length;
  }

  loadFromMemory(vehicles: Vehicle[]) {
    this.vehicles = vehicles.map((v) => VehicleSchema.parse(v));
    this.byId = new Map(this.vehicles.map((v) => [v.id, v]));
  }

  all(): Vehicle[] {
    return this.vehicles;
  }

  getById(id: string): Vehicle | undefined {
    return this.byId.get(id);
  }

  search(filters: VehicleFilters, limit = 12): {
    matches: Vehicle[];
    totalMatches: number;
    appliedFilters: VehicleFilters;
  } {
    const { matches, totalMatches } = filterAndSortVehicles(this.vehicles, filters, limit);
    return {
      matches,
      totalMatches,
      appliedFilters: filters,
    };
  }

  findClosestAlternatives(
    filters: VehicleFilters,
    limit = 3
  ): {
    alternatives: Vehicle[];
    relaxedReason: string;
  } {
    const relaxations: Array<{ patch: Partial<VehicleFilters>; reason: string }> = [];

    if (filters.maxPrice !== undefined) {
      relaxations.push({
        patch: { maxPrice: Math.round(filters.maxPrice * 1.2) },
        reason: `increased max price by 20% to £${Math.round(filters.maxPrice * 1.2).toLocaleString('en-GB')}`,
      });
    }
    if (filters.maxMonthlyFinance !== undefined) {
      relaxations.push({
        patch: { maxMonthlyFinance: Math.round(filters.maxMonthlyFinance * 1.2) },
        reason: `increased monthly budget by 20% to £${Math.round(filters.maxMonthlyFinance * 1.2)}/mo`,
      });
    }
    if (filters.maxMileage !== undefined) {
      relaxations.push({
        patch: { maxMileage: filters.maxMileage + 20000 },
        reason: `increased max mileage to ${(filters.maxMileage + 20000).toLocaleString('en-GB')} miles`,
      });
    }
    if (filters.fuel !== undefined) {
      relaxations.push({
        patch: { fuel: undefined },
        reason: 'widened fuel type to all powertrains',
      });
    }
    if (filters.transmission !== undefined) {
      relaxations.push({
        patch: { transmission: undefined },
        reason: 'widened transmission to Manual & Automatic',
      });
    }
    if (filters.bodyType !== undefined) {
      relaxations.push({
        patch: { bodyType: undefined },
        reason: 'widened body type',
      });
    }

    for (const rel of relaxations) {
      const relaxed: VehicleFilters = { ...filters, ...rel.patch };
      const res = this.search(relaxed, limit);
      if (res.matches.length > 0) {
        return { alternatives: res.matches, relaxedReason: rel.reason };
      }
    }

    const broad = this.search(
      {
        minSeats: filters.minSeats,
        sortBy: 'price_asc',
      },
      limit
    );
    return {
      alternatives: broad.matches,
      relaxedReason: 'showed closest available stock across all makes and fuels',
    };
  }
}
