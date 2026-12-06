import { AppError, isRecord, isUuid } from "../errors";
import { GeocodingAdapter } from "../adapters/geocoding.adapter";
import { JobPublisher } from "../adapters/job-publisher.adapter";
import { LostFoundRepository } from "../repositories/lost-found.repository";
import { Coordinates, LostFoundDto, LostFoundKind, LostFoundRecord } from "../types";

const kinds: LostFoundKind[] = ["LOST", "FOUND"];

export class LostFoundService {
  constructor(
    private readonly reports: LostFoundRepository,
    private readonly jobs: JobPublisher,
    private readonly geocoding: GeocodingAdapter
  ) {}

  async createReport(input: unknown, ownerId: string): Promise<LostFoundRecord> {
    if (!isUuid(ownerId)) {
      throw new AppError(401, "UNAUTHENTICATED", "Authenticated owner identity is required");
    }
    const dto = await this.validateDto(input);
    const report = await this.reports.create(dto, ownerId);
    if (report.kind === "FOUND") {
      try {
        await this.jobs.publish("proximity.match", {
          reportId: report.id,
          kind: report.kind,
          lat: report.lat,
          lng: report.lng,
          radiusKm: 5
        });
      } catch (error) {
        console.warn("FOUND report was saved but proximity job enqueue failed", error);
      }
    }
    return report;
  }

  async searchNearby(
    lat: number,
    lng: number,
    radiusKm: number
  ): Promise<LostFoundRecord[]> {
    this.validateSearch(lat, lng, radiusKm);
    return this.reports.searchNearby(lat, lng, radiusKm);
  }

  private async validateDto(input: unknown): Promise<LostFoundDto> {
    if (!isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Lost and found payload must be an object");
    }
    const { kind, speciesId, description, address } = input;
    if (
      typeof kind !== "string" ||
      !kinds.includes(kind as LostFoundKind) ||
      !isUuid(speciesId) ||
      typeof description !== "string" ||
      description.trim().length === 0 ||
      description.length > 5000
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Lost and found payload is invalid");
    }
    const photoKey = input.photoKey ?? input.photo_key ?? null;
    if (photoKey !== null && typeof photoKey !== "string") {
      throw new AppError(400, "VALIDATION_FAILED", "photoKey must be a string");
    }
    const coordinates = await this.resolveCoordinates(input, address);
    return {
      kind: kind as LostFoundKind,
      speciesId,
      description: description.trim(),
      photoKey: typeof photoKey === "string" ? photoKey : null,
      coordinates
    };
  }

  private async resolveCoordinates(
    input: Record<string, unknown>,
    address: unknown
  ): Promise<Coordinates> {
    const hasLat = input.lat !== undefined && input.lat !== null;
    const hasLng = input.lng !== undefined && input.lng !== null;
    if (hasLat !== hasLng) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "lat and lng must be provided together"
      );
    }
    if (hasLat && hasLng) {
      const lat = input.lat;
      const lng = input.lng;
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !this.validCoordinates(lat, lng)
      ) {
        throw new AppError(400, "VALIDATION_FAILED", "Coordinates are invalid");
      }
      return { lat, lng };
    }
    if (typeof address !== "string" || address.trim().length === 0) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "Coordinates or an address is required"
      );
    }
    return this.geocoding.geocode(address.trim());
  }

  private validateSearch(lat: number, lng: number, radiusKm: number): void {
    if (
      !this.validCoordinates(lat, lng) ||
      !Number.isFinite(radiusKm) ||
      radiusKm <= 0 ||
      radiusKm > 1000
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Coordinates or radiusKm are invalid");
    }
  }

  private validCoordinates(lat: number, lng: number): boolean {
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    );
  }
}
