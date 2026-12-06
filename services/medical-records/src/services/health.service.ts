import { MedicalRepository } from "../repositories/medical.repository";

export class HealthService {
  constructor(private readonly medical: MedicalRepository) {}

  async check(): Promise<{ status: "ok" }> {
    await this.medical.ping();
    return { status: "ok" };
  }
}
