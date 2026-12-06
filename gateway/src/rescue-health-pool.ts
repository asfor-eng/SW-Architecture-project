interface RescueInstance {
  url: string;
  healthy: boolean;
  consecutiveFailures: number;
}

export class RescueHealthPool {
  private readonly instances: RescueInstance[];
  private interval: NodeJS.Timeout | undefined;
  private nextIndex = 0;
  private polling = false;

  constructor(urls: string[]) {
    if (urls.length === 0) {
      throw new Error("At least one rescue-geo URL must be configured");
    }
    this.instances = urls.map((url) => ({
      url: url.replace(/\/+$/, ""),
      healthy: false,
      consecutiveFailures: 0
    }));
  }

  start(): void {
    if (this.interval) return;
    void this.poll();
    this.interval = setInterval(() => void this.poll(), 5000);
    this.interval.unref();
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
  }

  choose(): string | null {
    const healthy = this.instances.filter((instance) => instance.healthy);
    if (healthy.length === 0) return null;
    const selected = healthy[this.nextIndex % healthy.length];
    this.nextIndex = (this.nextIndex + 1) % healthy.length;
    return selected.url;
  }

  private async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      await Promise.all(this.instances.map((instance) => this.check(instance)));
    } finally {
      this.polling = false;
    }
  }

  private async check(instance: RescueInstance): Promise<void> {
    const wasHealthy = instance.healthy;
    try {
      const response = await fetch(`${instance.url}/health`, {
        signal: AbortSignal.timeout(1500)
      });
      if (!response.ok) {
        throw new Error(`Health endpoint returned ${response.status}`);
      }
      await response.body?.cancel();
      instance.consecutiveFailures = 0;
      instance.healthy = true;
      if (!wasHealthy) {
        console.info("rescue-geo instance is healthy", instance.url);
      }
    } catch (error) {
      instance.consecutiveFailures += 1;
      if (instance.consecutiveFailures >= 3) {
        instance.healthy = false;
        if (wasHealthy || instance.consecutiveFailures === 3) {
          console.warn("rescue-geo instance marked unhealthy", {
            url: instance.url,
            error
          });
        }
      }
    }
  }
}
