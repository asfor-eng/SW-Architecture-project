import { Request, Response } from "express";
import { AppError } from "../errors";
import { ApplicationService } from "../services/application.service";
import { routeParam } from "./route-param";

export class ApplicationController {
  constructor(private readonly applications: ApplicationService) {}

  submitApplication = async (req: Request, res: Response): Promise<void> => {
    const userId = req.get("X-User-Id");
    if (!userId) {
      throw new AppError(401, "UNAUTHENTICATED", "Authenticated user identity is required");
    }
    res
      .status(201)
      .json(await this.applications.submitApplication(userId, req.body));
  };

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const decidedBy = req.get("X-User-Id");
    if (!decidedBy) {
      throw new AppError(401, "UNAUTHENTICATED", "Authenticated user identity is required");
    }
    res
      .status(200)
      .json(
        await this.applications.updateStatus(
          routeParam(req.params.id),
          decidedBy,
          req.body
        )
      );
  };
}
