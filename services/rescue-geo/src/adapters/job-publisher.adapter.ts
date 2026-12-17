import { Queue } from "bullmq";
import IORedis from "ioredis";

export class JobPublisher {
  private readonly redis: IORedis;
  private readonly queue: Queue;

  constructor(redisUrl: string, private readonly timeoutMs = 1000) {
    this.redis = new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
      connectTimeout: 1000
    });
    this.redis.on("error", (error) =>
      console.warn("rescue-geo Redis connection error", error)
    );
    this.queue = new Queue("pet-portal", { connection: this.redis });
    this.queue.on("error", (error) => console.warn("rescue-geo queue error", error.message));
  }

  async publish(
    name: "shelter.sos-notification" | "proximity.match",
    data: Record<string, unknown>
  ): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.queue.add(name, data, {
          attempts: 5,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: 1000
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Redis job enqueue timed out")),
            this.timeoutMs
          );
          timer.unref();
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    await this.queue.close();
    if (this.redis.status !== "end") {
      await this.redis.quit();
    }
  }
}
