import { Request, Response } from "express";
import { ProfileService } from "../services/profile.service";
import { routeParam } from "./route-param";

export class InternalAnimalController {
  constructor(private readonly profiles: ProfileService) {}

  updateClearance = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(await this.profiles.updateClearance(routeParam(req.params.id), req.body));
  };
}
