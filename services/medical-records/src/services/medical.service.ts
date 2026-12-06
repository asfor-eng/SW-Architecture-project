import { AppError, isRecord, isUuid } from "../errors";
import { CoreSyncAdapter } from "../adapters/core-sync.adapter";
import { AuditRepository } from "../repositories/audit.repository";
import { MedicalRepository } from "../repositories/medical.repository";
import {
  Actor,
  ClearanceDto,
  MedicalRecord,
  RecordType,
  UserRole
} from "../types";

const recordTypes: RecordType[] = ["VACCINATION", "TREATMENT", "SURGERY", "NOTE"];

export class MedicalService {
  constructor(
    private readonly medical: MedicalRepository,
    private readonly audits: AuditRepository,
    private readonly coreSync: CoreSyncAdapter
  ) {}

  async getAnimalRecords(
    animalId: string,
    actor: Actor
  ): Promise<{
    records: MedicalRecord[];
    latestClearance: Awaited<ReturnType<MedicalRepository["latestClearance"]>>;
  }> {
    const authorized = this.requireMedicalActor(animalId, actor);
    const [records, latestClearance] = await Promise.all([
      this.medical.listRecords(animalId),
      this.medical.latestClearance(animalId)
    ]);
    await this.audits.append({ ...authorized, outcome: "ALLOWED" });
    return { records, latestClearance };
  }

  async addAnimalRecord(
    animalId: string,
    dto: unknown,
    actor: Actor
  ): Promise<{ record: MedicalRecord; clearance: unknown }> {
    const authorized = this.requireMedicalActor(animalId, actor);
    if (!isRecord(dto)) {
      throw new AppError(400, "VALIDATION_FAILED", "Medical record payload must be an object");
    }
    const { type, details, recordDate, clearance } = dto;
    if (
      typeof type !== "string" ||
      !recordTypes.includes(type as RecordType) ||
      typeof details !== "string" ||
      details.trim().length === 0 ||
      details.length > 10000 ||
      !this.isDate(recordDate)
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Medical record payload is invalid");
    }

    let clearanceDto: ClearanceDto | null = null;
    if (clearance !== undefined && clearance !== null) {
      if (
        !isRecord(clearance) ||
        typeof clearance.cleared !== "boolean" ||
        !this.isDate(clearance.validUntil)
      ) {
        throw new AppError(400, "VALIDATION_FAILED", "Health clearance payload is invalid");
      }
      clearanceDto = {
        cleared: clearance.cleared,
        validUntil: clearance.validUntil
      };
    }

    const saved = await this.medical.addRecord(
      {
        animalId,
        vetId: authorized.userId,
        type: type as RecordType,
        details: details.trim(),
        recordDate
      },
      clearanceDto
    );
    await this.audits.append({ ...authorized, outcome: "ALLOWED" });
    if (saved.clearance) {
      await this.coreSync.updateClearance(animalId, saved.clearance.cleared);
    }
    return saved;
  }

  private requireMedicalActor(
    animalId: string,
    actor: Actor
  ): { userId: string; role: UserRole; ip: string | null; endpoint: string } {
    if (!isUuid(animalId)) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal ID must be a UUID");
    }
    if (!actor.userId || !isUuid(actor.userId)) {
      throw new AppError(401, "UNAUTHENTICATED", "Authenticated user identity is required");
    }
    if (actor.role !== "MEDICAL") {
      throw new AppError(403, "FORBIDDEN", "Only MEDICAL users can access medical records");
    }
    return {
      userId: actor.userId,
      role: "MEDICAL",
      ip: actor.ip ?? null,
      endpoint: actor.endpoint
    };
  }

  private isDate(value: unknown): value is string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
}
