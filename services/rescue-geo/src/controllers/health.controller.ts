import { Request, Response } from "express";
import { HealthService } from "../services/health.service";

export class HealthController {
  constructor(private readonly health: HealthService) {}

  check = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.health.check());
  };
}
