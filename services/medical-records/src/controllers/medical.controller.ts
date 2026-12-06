import { Request, Response } from "express";
import { MedicalService } from "../services/medical.service";
import { Actor } from "../types";

function actorFromRequest(req: Request): Actor {
  return {
    userId: req.get("X-User-Id"),
    role: req.get("X-User-Role"),
    ip: req.get("X-Forwarded-For")?.split(",")[0]?.trim() ?? req.ip,
    endpoint: req.originalUrl
  };
}

export class MedicalController {
  constructor(private readonly medical: MedicalService) {}

  getAnimalRecords = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(
        await this.medical.getAnimalRecords(
          req.params.id as string,
          actorFromRequest(req)
        )
      );
  };

  addAnimalRecord = async (req: Request, res: Response): Promise<void> => {
    res
      .status(201)
      .json(
        await this.medical.addAnimalRecord(
          req.params.id as string,
          req.body,
          actorFromRequest(req)
        )
      );
  };
}
