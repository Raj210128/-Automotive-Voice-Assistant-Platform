export class TokenBucketRateLimiter {
  private buckets = new Map<string, { tokens: number; lastRefillMs: number }>();

  constructor(
    private readonly maxTokens: number,
    private readonly refillIntervalMs: number
  ) {}

  allow(key: string): { allowed: boolean; retryAfterMs: number } {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing) {
      this.buckets.set(key, { tokens: this.maxTokens - 1, lastRefillMs: now });
      return { allowed: true, retryAfterMs: 0 };
    }

    const elapsed = now - existing.lastRefillMs;
    const refillRate = this.maxTokens / this.refillIntervalMs;
    const replenished = Math.min(this.maxTokens, existing.tokens + elapsed * refillRate);

    if (replenished < 1) {
      const needed = 1 - replenished;
      const retryAfterMs = Math.ceil(needed / refillRate);
      return { allowed: false, retryAfterMs };
    }

    existing.tokens = replenished - 1;
    existing.lastRefillMs = now;
    return { allowed: true, retryAfterMs: 0 };
  }

  cleanup(maxAgeMs = 15 * 60 * 1000) {
    const cutoff = Date.now() - maxAgeMs;
    for (const [k, v] of this.buckets.entries()) {
      if (v.lastRefillMs < cutoff) {
        this.buckets.delete(k);
      }
    }
  }
}
