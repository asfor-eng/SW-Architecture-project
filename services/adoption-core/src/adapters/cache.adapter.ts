import Redis from "ioredis";

export class CacheAdapter {
  constructor(private readonly client: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    return value === null ? null : (JSON.parse(value) as T);
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  }

  async invalidate(key: string): Promise<void> {
    await this.client.del(key);
  }

  async invalidateByPrefix(prefix: string): Promise<void> {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        "MATCH",
        `${prefix}*`,
        "COUNT",
        100
      );
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
      cursor = nextCursor;
    } while (cursor !== "0");
  }
}
