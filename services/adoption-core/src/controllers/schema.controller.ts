import { Request, Response } from "express";
import { routeParam } from "./route-param";
import { SchemaService } from "../services/schema.service";

export class SchemaController {
  constructor(private readonly schemas: SchemaService) {}

  listSpecies = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.schemas.listSpecies());
  };

  getSpeciesSchema = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(await this.schemas.getSpeciesSchema(routeParam(req.params.id)));
  };

  addCustomField = async (req: Request, res: Response): Promise<void> => {
    res
      .status(201)
      .json(await this.schemas.addCustomField(routeParam(req.params.id), req.body));
  };
}
