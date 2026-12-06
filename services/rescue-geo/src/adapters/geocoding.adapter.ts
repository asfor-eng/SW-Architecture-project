import { AppError } from "../errors";
import { Coordinates } from "../types";

interface NominatimResult {
  lat: string;
  lon: string;
}

export class GeocodingAdapter {
  private consecutiveFailures = 0;
  private circuitOpenedAt = 0;

  constructor(
    private readonly endpoint: string,
    private readonly userAgent: string,
    private readonly timeoutMs = 1500,
    private readonly failureThreshold = 3,
    private readonly resetAfterMs = 30_000
  ) {}

  async geocode(address: string): Promise<Coordinates> {
    if (
      this.consecutiveFailures >= this.failureThreshold &&
      Date.now() - this.circuitOpenedAt < this.resetAfterMs
    ) {
      throw new AppError(503, "UNAVAILABLE", "Address geocoding is temporarily unavailable");
    }
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.consecutiveFailures = 0;
    }

    const url = new URL(this.endpoint);
    url.searchParams.set("q", address);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");

    try {
      const response = await fetch(url, {
        headers: { "user-agent": this.userAgent, accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs)
      });
      if (!response.ok) {
        await response.body?.cancel();
        this.recordFailure();
        throw new AppError(503, "UNAVAILABLE", "Address geocoding is unavailable");
      }
      const results = (await response.json()) as NominatimResult[];
      const first = results[0];
      if (!first) {
        this.consecutiveFailures = 0;
        throw new AppError(400, "VALIDATION_FAILED", "Address could not be geocoded");
      }
      const lat = Number(first.lat);
      const lng = Number(first.lon);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        this.recordFailure();
        throw new AppError(503, "UNAVAILABLE", "Address geocoding returned invalid coordinates");
      }
      this.consecutiveFailures = 0;
      return { lat, lng };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      this.recordFailure();
      throw new AppError(503, "UNAVAILABLE", "Address geocoding is unavailable");
    }
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.circuitOpenedAt = Date.now();
    }
  }
}
