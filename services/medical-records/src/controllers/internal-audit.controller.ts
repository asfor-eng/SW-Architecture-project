import { Request, Response } from "express";
import { AuditService } from "../services/audit.service";

export class InternalAuditController {
  constructor(private readonly audits: AuditService) {}

  logAttempt = async (req: Request, res: Response): Promise<void> => {
    await this.audits.logAttempt(req.body);
    res.status(204).end();
  };
}
