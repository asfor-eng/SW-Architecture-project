import { AppError, isRecord, isUuid } from "../errors";
import { JobPublisher } from "../adapters/job-publisher.adapter";
import { SosRepository } from "../repositories/sos.repository";
import { Coordinates, SosDto, SosPayloadMatch, SosRecord } from "../types";

export class SosService {
  constructor(
    private readonly sos: SosRepository,
    private readonly jobs: JobPublisher
  ) {}

  async createSos(
    input: unknown,
    idempotencyKey: string | undefined,
    reporterId: string | null
  ): Promise<{ reportId: string; status: string }> {
    if (!idempotencyKey || idempotencyKey.trim().length === 0) {
      throw new AppError(400, "VALIDATION_FAILED", "Idempotency-Key header is required");
    }
    if (idempotencyKey.length > 200) {
      throw new AppError(400, "VALIDATION_FAILED", "Idempotency-Key is too long");
    }
    if (reporterId !== null && !isUuid(reporterId)) {
      throw new AppError(401, "UNAUTHENTICATED", "Reporter identity is invalid");
    }
    const dto = this.validateDto(input);
    const payload: SosPayloadMatch = {
      lat: dto.lat,
      lng: dto.lng,
      description: dto.description,
      photoKey: dto.photoKey
    };

    const existing = await this.sos.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      return this.replayOrConflict(existing, payload);
    }

    let created: SosRecord;
    try {
      created = await this.sos.create(dto, idempotencyKey, reporterId);
    } catch (error) {
      if (!this.isUniqueViolation(error)) {
        throw error;
      }
      const concurrent = await this.sos.findByIdempotencyKey(idempotencyKey);
      if (!concurrent) {
        throw error;
      }
      return this.replayOrConflict(concurrent, payload);
    }

    try {
      await this.jobs.publish("shelter.sos-notification", {
        reportId: created.reportId,
        lat: created.lat,
        lng: created.lng,
        description: created.description
      });
    } catch (error) {
      console.warn("SOS report was saved but notification enqueue failed", error);
    }
    return { reportId: created.reportId, status: created.status };
  }

  async acceptSos(reportId: string, shelterUserId: string | undefined): Promise<SosRecord> {
    if (!isUuid(reportId)) {
      throw new AppError(400, "VALIDATION_FAILED", "SOS report ID must be a UUID");
    }
    if (!isUuid(shelterUserId)) {
      throw new AppError(401, "UNAUTHENTICATED", "Shelter user identity is required");
    }
    const accepted = await this.sos.accept(reportId, shelterUserId);
    if (accepted) {
      return accepted;
    }
    const existing = await this.sos.findById(reportId);
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "SOS report was not found");
    }
    throw new AppError(409, "CONFLICT", "SOS report is no longer open");
  }

  async listActiveSosNearby(
    lat: number,
    lng: number,
    radiusKm: number
  ): Promise<SosRecord[]> {
    this.validateSearch(lat, lng, radiusKm);
    return this.sos.listActiveNearby(lat, lng, radiusKm);
  }

  private validateDto(input: unknown): SosDto {
    if (!isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "SOS payload must be an object");
    }
    const { lat, lng, description } = input;
    const photoKey = input.photoKey ?? input.photo_key ?? null;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !this.validCoordinates(lat, lng) ||
      typeof description !== "string" ||
      description.trim().length === 0 ||
      description.length > 5000 ||
      (photoKey !== null && typeof photoKey !== "string")
    ) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "SOS requires valid lat, lng, and description values"
      );
    }
    return {
      lat,
      lng,
      description: description.trim(),
      photoKey: typeof photoKey === "string" ? photoKey : null
    };
  }

  private replayOrConflict(
    existing: SosRecord,
    payload: SosPayloadMatch
  ): { reportId: string; status: string } {
    if (!this.sos.matchesPayload(existing, payload)) {
      throw new AppError(
        409,
        "CONFLICT",
        "Idempotency-Key was already used with a different SOS payload"
      );
    }
    return { reportId: existing.reportId, status: existing.status };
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

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    );
  }
}
