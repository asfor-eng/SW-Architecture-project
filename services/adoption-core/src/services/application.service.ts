import { randomUUID } from "node:crypto";
import { AppError, isRecord, isUuid } from "../errors";
import { CacheAdapter } from "../adapters/cache.adapter";
import { JobPublisher } from "../adapters/job-publisher.adapter";
import { ApplicationRepository } from "../repositories/application.repository";
import { ApplicationRecord, ApplicationStatus } from "../types";

export class ApplicationService {
  constructor(
    private readonly applications: ApplicationRepository,
    private readonly jobs: JobPublisher,
    private readonly cache?: CacheAdapter
  ) {}

  async submitApplication(userId: string, input: unknown): Promise<ApplicationRecord> {
    if (!isUuid(userId) || !isRecord(input) || !isUuid(input.animalId)) {
      throw new AppError(400, "VALIDATION_FAILED", "A valid animalId is required");
    }
    const answers = input.answers === undefined ? {} : input.answers;
    if (!isRecord(answers)) {
      throw new AppError(400, "VALIDATION_FAILED", "Application answers must be an object");
    }
    const application = await this.applications.submit(randomUUID(), input.animalId, userId, answers);
    // The animal is now reserved (PENDING); drop cached search results so a refresh shows it.
    await this.cache?.invalidateByPrefix("animal-search:");
    return application;
  }

  async updateStatus(
    applicationId: string,
    decidedBy: string,
    input: unknown
  ): Promise<ApplicationRecord> {
    if (!isUuid(applicationId) || !isUuid(decidedBy) || !isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Application update is invalid");
    }
    const status = input.status;
    if (status !== "APPROVED" && status !== "REJECTED") {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "Status must be APPROVED or REJECTED"
      );
    }
    const updated = await this.applications.updateStatus(
      applicationId,
      status as Exclude<ApplicationStatus, "PENDING">,
      decidedBy
    );
    if (!updated) {
      if (!(await this.applications.exists(applicationId))) {
        throw new AppError(404, "NOT_FOUND", "Application was not found");
      }
      throw new AppError(409, "CONFLICT", "Only pending applications can be decided");
    }
    await this.jobs.publish("email.send", {
      applicationId: updated.id,
      recipientUserId: updated.user_id,
      status: updated.status
    });
    return updated;
  }
}
