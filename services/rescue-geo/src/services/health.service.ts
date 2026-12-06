import { LostFoundRepository } from "../repositories/lost-found.repository";
import { SosRepository } from "../repositories/sos.repository";

export class HealthService {
  constructor(
    private readonly sos: SosRepository,
    private readonly lostFound: LostFoundRepository
  ) {}

  async check(): Promise<{ status: "ok" }> {
    await Promise.all([this.sos.ping(), this.lostFound.ping()]);
    return { status: "ok" };
  }
}
