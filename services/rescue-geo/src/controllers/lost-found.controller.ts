import { Request, Response } from "express";
import { LostFoundService } from "../services/lost-found.service";

function queryNumber(value: unknown): number {
  if (typeof value !== "string" || value.trim() === "") return Number.NaN;
  return Number(value);
}

export class LostFoundController {
  constructor(private readonly lostFound: LostFoundService) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const ownerId = req.get("X-User-Id") ?? "";
    res
      .status(201)
      .json(await this.lostFound.createReport(req.body, ownerId));
  };

  searchNearby = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(
      await this.lostFound.searchNearby(
        queryNumber(req.query.lat),
        queryNumber(req.query.lng),
        queryNumber(req.query.radiusKm)
      )
    );
  };
}
