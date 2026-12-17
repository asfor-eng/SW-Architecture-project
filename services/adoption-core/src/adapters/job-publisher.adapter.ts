import { Queue } from "bullmq";

function redisConnection(url: string) {
  const parsed = new URL(url);
  const database = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: database,
    maxRetriesPerRequest: null,
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {})
  };
}

export class JobPublisher {
  private readonly queue: Queue;

  constructor(redisUrl: string) {
    this.queue = new Queue("pet-portal", {
      connection: redisConnection(redisUrl)
    });
    this.queue.on("error", (error) => console.error("adoption-core queue error", error.message));
  }

  async publish(
    name: "email.send" | "thumbnail.resize",
    data: Record<string, unknown>
  ): Promise<void> {
    await this.queue.add(name, data, {
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 1000
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
