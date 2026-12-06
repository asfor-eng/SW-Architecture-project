import { AppError, isRecord, isUuid } from "../errors";
import { AuditRepository } from "../repositories/audit.repository";
import { AuditAttempt, AuditOutcome, UserRole } from "../types";

const roles: UserRole[] = ["PUBLIC", "SHELTER", "MEDICAL", "ADMIN"];

export class AuditService {
  constructor(private readonly audits: AuditRepository) {}

  async logAttempt(input: unknown): Promise<void> {
    if (!isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Audit payload must be an object");
    }
    const userId = input.userId;
    const role = input.role;
    const ip = input.ip;
    const endpoint = input.endpoint;
    const outcome = input.outcome;
    if (
      (userId !== null && !isUuid(userId)) ||
      typeof role !== "string" ||
      !(roles.includes(role as UserRole) || role === "UNKNOWN") ||
      (ip !== null && (typeof ip !== "string" || ip.length > 64)) ||
      typeof endpoint !== "string" ||
      endpoint.length === 0 ||
      endpoint.length > 2048 ||
      (outcome !== "ALLOWED" && outcome !== "DENIED")
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Audit payload is invalid");
    }
    if (outcome === "ALLOWED" && (userId === null || role !== "MEDICAL")) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "Allowed medical access audits require a medical user"
      );
    }

    const attempt: AuditAttempt = {
      userId: userId as string | null,
      role,
      ip: ip as string | null,
      endpoint,
      outcome: outcome as AuditOutcome
    };
    await this.audits.append(attempt);
  }

}
