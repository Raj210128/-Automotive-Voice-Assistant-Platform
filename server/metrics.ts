import type { LatencyMetrics } from '../shared/schemas.js';

export class LatencyTracker {
  private records: LatencyMetrics[] = [];

  record(metric: LatencyMetrics) {
    this.records.push(metric);
    if (this.records.length > 500) {
      this.records.shift();
    }
  }

  getAll(): LatencyMetrics[] {
    return this.records;
  }

  summary() {
    const values = this.records
      .map((r) => r.endToFirstAudioMs)
      .filter((n): n is number => typeof n === 'number' && n > 0)
      .sort((a, b) => a - b);

    const pct = (p: number) => {
      if (values.length === 0) return null;
      const idx = Math.min(values.length - 1, Math.floor((p / 100) * values.length));
      return values[idx];
    };

    return {
      count: values.length,
      p50EndToFirstAudioMs: pct(50),
      p95EndToFirstAudioMs: pct(95),
      minMs: values[0] ?? null,
      maxMs: values[values.length - 1] ?? null,
    };
  }
}
