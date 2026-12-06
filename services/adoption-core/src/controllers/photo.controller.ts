import { Request, Response } from "express";
import { PhotoService } from "../services/photo.service";
import { routeParam } from "./route-param";

export class PhotoController {
  constructor(private readonly photos: PhotoService) {}

  upload = async (req: Request, res: Response): Promise<void> => {
    res
      .status(201)
      .json(await this.photos.upload(routeParam(req.params.id), req.file));
  };
}
