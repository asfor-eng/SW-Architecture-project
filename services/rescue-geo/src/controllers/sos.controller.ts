import { Request, Response } from "express";
import { SosService } from "../services/sos.service";

function routeParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

export class SosController {
  constructor(private readonly sos: SosService) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const reporterId = req.get("X-User-Id") ?? null;
    res
      .status(201)
      .json(
        await this.sos.createSos(
          req.body,
          req.get("Idempotency-Key"),
          reporterId
        )
      );
  };

  accept = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(
        await this.sos.acceptSos(
          routeParam(req.params.id),
          req.get("X-User-Id")
        )
      );
  };
}
