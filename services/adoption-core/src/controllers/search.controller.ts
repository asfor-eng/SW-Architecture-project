import { Request, Response } from "express";
import { SearchService } from "../services/search.service";

export class SearchController {
  constructor(private readonly search: SearchService) {}

  searchAnimals = async (req: Request, res: Response): Promise<void> => {
    res
      .status(200)
      .json(await this.search.searchAnimals(req.query as Record<string, unknown>));
  };
}
