import type { Vehicle, VehicleFilters } from './schemas.js';

const PHONETIC_ALIASES: Array<[RegExp, string]> = [
  [/\bvw\b|\bfolkswagen\b|\bvolkswagon\b|\bvolks\b/gi, 'volkswagen'],
  [/\bkashkai\b|\bcashkai\b|\bqashkai\b|\bkashqai\b|\bquashqai\b/gi, 'qashqai'],
  [/\bvoxall\b|\bvauxall\b|\bvoxhall\b|\bopel\b/gi, 'vauxhall'],
  [/\bmerc\b|\bmercedes\b/gi, 'mercedes-benz'],
  [/\bbeemer\b|\bbimmer\b/gi, 'bmw'],
  [/\bhiunday\b|\bhunday\b|\bhyundia\b/gi, 'hyundai'],
  [/\btuscon\b|\btukson\b/gi, 'tucson'],
  [/\bsportidge\b|\bsportij\b/gi, 'sportage'],
  [/\bshkoda\b/gi, 'skoda'],
  [/\bpujo\b|\bpeugot\b|\bpergeot\b/gi, 'peugeot'],
  [/\breno\b|\brenalt\b/gi, 'renault'],
  [/\bevoak\b|\bevoke\b/gi, 'evoque'],
  [/\bmoka\b/gi, 'mokka'],
  [/\bkaroq\b|\boctavia\b/gi, 'octavia'],
  [/\bmg\s*4\b/gi, 'mg4'],
  [/\bid\s*3\b/gi, 'id.3'],
  [/\byarris\b/gi, 'yaris'],
  [/\bcorola\b/gi, 'corolla'],
  [/\bfiesta\b/gi, 'fiesta'],
  [/\btesla\b/gi, 'tesla'],
  [/\belectric\b|\bev\b/gi, 'electric'],
  [/\bphev\b|\bplug in\b/gi, 'plug-in hybrid'],
];

export function normalizeCarText(raw: string): string {
  let s = raw.toLowerCase().trim();
  for (const [pattern, replacement] of PHONETIC_ALIASES) {
    s = s.replace(pattern, replacement);
  }
  return s.replace(/\s+/g, ' ');
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function fuzzyIncludes(haystack: string, needle: string): boolean {
  const normH = normalizeCarText(haystack);
  const normN = normalizeCarText(needle);
  if (!normN) return true;
  if (normH.includes(normN)) return true;

  const hTokens = normH.split(/[\s\-./]+/).filter(Boolean);
  const nTokens = normN.split(/[\s\-./]+/).filter(Boolean);
  return nTokens.every((nt) => {
    if (nt.length <= 2) return hTokens.some((ht) => ht === nt);
    const maxDist = nt.length >= 6 ? 2 : 1;
    return hTokens.some(
      (ht) => ht.includes(nt) || nt.includes(ht) || levenshtein(ht, nt) <= maxDist
    );
  });
}

export function filterAndSortVehicles(
  vehicles: Vehicle[],
  filters: VehicleFilters,
  limit = 12
): { matches: Vehicle[]; totalMatches: number } {
  const matches = vehicles.filter((v) => {
    if (filters.make && !fuzzyIncludes(v.make, filters.make)) return false;
    if (filters.model && !fuzzyIncludes(v.model, filters.model)) return false;
    if (filters.fuel && v.fuel !== filters.fuel) return false;
    if (filters.transmission && v.transmission !== filters.transmission) return false;
    if (filters.bodyType && v.bodyType !== filters.bodyType) return false;
    if (filters.minPrice !== undefined && v.price < filters.minPrice) return false;
    if (filters.maxPrice !== undefined && v.price > filters.maxPrice) return false;
    if (
      filters.maxMonthlyFinance !== undefined &&
      v.monthlyFinance > filters.maxMonthlyFinance
    ) {
      return false;
    }
    if (filters.maxMileage !== undefined && v.mileage > filters.maxMileage) {
      return false;
    }
    if (filters.minYear !== undefined && v.year < filters.minYear) return false;
    if (filters.minSeats !== undefined && v.seats < filters.minSeats) return false;
    if (
      filters.minBootSpaceLitres !== undefined &&
      v.bootSpaceLitres < filters.minBootSpaceLitres
    ) {
      return false;
    }
    if (
      filters.maxInsuranceGroup !== undefined &&
      v.insuranceGroup > filters.maxInsuranceGroup
    ) {
      return false;
    }
    if (filters.colour && !fuzzyIncludes(v.colour, filters.colour)) return false;
    if (filters.query) {
      const searchable = `${v.year} ${v.make} ${v.model} ${v.trim} ${v.fuel} ${v.transmission} ${v.bodyType} ${v.colour} ${v.features.join(' ')}`;
      if (!fuzzyIncludes(searchable, filters.query)) return false;
    }
    return true;
  });

  const sortBy = filters.sortBy ?? 'relevance';
  const sorted = [...matches].sort((a, b) => {
    switch (sortBy) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'mileage_asc':
        return a.mileage - b.mileage;
      case 'year_desc':
        return b.year - a.year || a.price - b.price;
      case 'monthly_asc':
        return a.monthlyFinance - b.monthlyFinance;
      case 'relevance':
      default:
        return b.year - a.year || a.mileage - b.mileage;
    }
  });

  return {
    matches: sorted.slice(0, limit),
    totalMatches: sorted.length,
  };
}
