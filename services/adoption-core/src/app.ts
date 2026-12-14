import express, { Express } from "express";
import multer from "multer";
import { ApplicationController } from "./controllers/application.controller";
import { AnimalController } from "./controllers/animal.controller";
import { AuthController } from "./controllers/auth.controller";
import { InternalAnimalController } from "./controllers/internal-animal.controller";
import { PhotoController } from "./controllers/photo.controller";
import { SchemaController } from "./controllers/schema.controller";
import { SearchController } from "./controllers/search.controller";
import { healthController } from "./controllers/health.controller";
import { asyncHandler } from "./middleware/async-handler";
import { errorHandler } from "./middleware/error-handler";

export interface AppControllers {
  auth: AuthController;
  schemas: SchemaController;
  animals: AnimalController;
  search: SearchController;
  applications: ApplicationController;
  photos: PhotoController;
  internalAnimals: InternalAnimalController;
}

export function createApp(controllers: AppControllers): Express {
  const app = express();
  // Services are publicly reachable on the free host, so only accept calls carrying the gateway's shared token.
  app.use((req, res, next) => {
    const token = process.env.INTERNAL_TOKEN;
    if (!token || req.path === "/health" || req.get("x-internal-token") === token) {
      next();
      return;
    }
    res.status(403).json({ code: "FORBIDDEN", message: "Direct service access is not allowed" });
  });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 }
  });

  app.use(express.json({ limit: "1mb" }));
  app.get("/health", healthController);
  app.post(
    "/api/v1/core/auth/register",
    asyncHandler(controllers.auth.register)
  );
  app.post("/api/v1/core/auth/login", asyncHandler(controllers.auth.login));
  app.get("/api/v1/core/species", asyncHandler(controllers.schemas.listSpecies));
  app.get(
    "/api/v1/core/species/:id/schema",
    asyncHandler(controllers.schemas.getSpeciesSchema)
  );
  app.post(
    "/api/v1/core/species/:id/fields",
    asyncHandler(controllers.schemas.addCustomField)
  );
  app.get(
    "/api/v1/core/animals",
    asyncHandler(controllers.search.searchAnimals)
  );
  app.post("/api/v1/core/animals", asyncHandler(controllers.animals.createAnimal));
  app.patch(
    "/api/v1/core/animals/:id",
    asyncHandler(controllers.animals.updateAnimal)
  );
  app.post(
    "/api/v1/core/animals/:id/photos",
    upload.single("photo"),
    asyncHandler(controllers.photos.upload)
  );
  app.post(
    "/api/v1/core/applications",
    asyncHandler(controllers.applications.submitApplication)
  );
  app.patch(
    "/api/v1/core/applications/:id/status",
    asyncHandler(controllers.applications.updateStatus)
  );
  app.patch(
    "/internal/animals/:id/clearance",
    asyncHandler(controllers.internalAnimals.updateClearance)
  );

  app.use((_req, res) => {
    res.status(404).json({ code: "NOT_FOUND", message: "Endpoint was not found" });
  });
  app.use(errorHandler);
  return app;
}
