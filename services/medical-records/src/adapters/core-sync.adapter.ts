import { AppError } from "../errors";

export class CoreSyncAdapter {
  constructor(
    private readonly coreServiceUrl: string,
    private readonly timeoutMs = 2000
  ) {}

  async updateClearance(animalId: string, isCleared: boolean): Promise<void> {
    let response: Response;
    try {
      response = await fetch(
        `${this.coreServiceUrl.replace(/\/+$/, "")}/internal/animals/${animalId}/clearance`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-internal-token": process.env.INTERNAL_TOKEN ?? ""
          },
          body: JSON.stringify({ isCleared }),
          signal: AbortSignal.timeout(this.timeoutMs)
        }
      );
    } catch {
      throw new AppError(
        503,
        "UNAVAILABLE",
        "Clearance was saved but could not be synchronized with adoption-core"
      );
    }
    await response.body?.cancel();
    if (!response.ok) {
      throw new AppError(
        503,
        "UNAVAILABLE",
        "Clearance was saved but could not be synchronized with adoption-core"
      );
    }
  }
}
