import { Request, Response } from "express";
import { ProfileService } from "../services/profile.service";
import { routeParam } from "./route-param";

export class AnimalController {
  constructor(private readonly profiles: ProfileService) {}

  createAnimal = async (req: Request, res: Response): Promise<void> => {
    res.status(201).json(await this.profiles.createAnimal(req.body));
  };

  updateAnimal = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(await this.profiles.updateAnimal(routeParam(req.params.id), req.body));
  };
}
