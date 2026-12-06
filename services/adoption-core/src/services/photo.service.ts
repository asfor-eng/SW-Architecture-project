import { randomUUID } from "node:crypto";
import { AppError, isUuid } from "../errors";
import { JobPublisher } from "../adapters/job-publisher.adapter";
import { StorageAdapter } from "../adapters/storage.adapter";
import { AnimalRepository } from "../repositories/animal.repository";

export interface PhotoUpload {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export class PhotoService {
  constructor(
    private readonly animals: AnimalRepository,
    private readonly storage: StorageAdapter,
    private readonly jobs: JobPublisher
  ) {}

  async upload(animalId: string, file: PhotoUpload | undefined) {
    if (!isUuid(animalId)) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal ID must be a UUID");
    }
    if (!file || !file.buffer || !file.mimetype.startsWith("image/")) {
      throw new AppError(400, "VALIDATION_FAILED", "An image file is required");
    }
    const animal = await this.animals.findById(animalId);
    if (!animal) {
      throw new AppError(404, "NOT_FOUND", "Animal was not found");
    }
    const basename = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "upload";
    const originalKey = `originals/${animalId}/${randomUUID()}-${basename}`;
    await this.storage.uploadOriginal(originalKey, file.buffer, file.mimetype);
    const photo = await this.animals.createPhoto(animalId, originalKey);
    await this.jobs.publish("thumbnail.resize", {
      photoId: photo.id,
      animalId,
      originalKey
    });
    return photo;
  }
}
