import express, { Express } from "express";
import { HealthController } from "./controllers/health.controller";
import { InternalAuditController } from "./controllers/internal-audit.controller";
import { MedicalController } from "./controllers/medical.controller";
import { asyncHandler } from "./middleware/async-handler";
import { errorHandler } from "./middleware/error-handler";

export interface AppControllers {
  medical: MedicalController;
  audit: InternalAuditController;
  health: HealthController;
}

export function createApp(controllers: AppControllers): Express {
  const app = express();
  app.disable("x-powered-by");
  // Services are publicly reachable on the free host, so only accept calls carrying the gateway's shared token.
  app.use((req, res, next) => {
    const token = process.env.INTERNAL_TOKEN;
    if (!token || req.path === "/health" || req.get("x-internal-token") === token) {
      next();
      return;
    }
    res.status(403).json({ code: "FORBIDDEN", message: "Direct service access is not allowed" });
  });
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", asyncHandler(controllers.health.check));
  app.post("/internal/audit", asyncHandler(controllers.audit.logAttempt));
  app.get(
    "/api/v1/medical/animals/:id/records",
    asyncHandler(controllers.medical.getAnimalRecords)
  );
  app.post(
    "/api/v1/medical/animals/:id/records",
    asyncHandler(controllers.medical.addAnimalRecord)
  );
  app.use((_req, res) => {
    res.status(404).json({ code: "NOT_FOUND", message: "Endpoint was not found" });
  });
  app.use(errorHandler);
  return app;
}
