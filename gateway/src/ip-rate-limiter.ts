interface WindowEntry {
  count: number;
  expiresAt: number;
}

export class IpRateLimiter {
  private readonly entries = new Map<string, WindowEntry>();
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {
    this.cleanupTimer = setInterval(() => this.cleanup(), windowMs);
    this.cleanupTimer.unref();
  }

  allow(ip: string): boolean {
    const now = Date.now();
    const entry = this.entries.get(ip);
    if (!entry || entry.expiresAt <= now) {
      this.entries.set(ip, { count: 1, expiresAt: now + this.windowMs });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count += 1;
    return true;
  }

  close(): void {
    clearInterval(this.cleanupTimer);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [ip, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(ip);
    }
  }
}
