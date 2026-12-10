/** Fixed window limiter, per key id, kept in memory. Good enough for a single instance. */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns true when the call is allowed. */
  allow(keyId: string): boolean {
    const current = this.now();
    const window = this.windows.get(keyId);
    if (!window || current - window.start >= this.windowMs) {
      this.windows.set(keyId, { start: current, count: 1 });
      return true;
    }
    if (window.count >= this.limit) return false;
    window.count += 1;
    return true;
  }
}
