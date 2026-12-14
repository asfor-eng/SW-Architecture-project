import express, { Express } from "express";
import { HealthController } from "./controllers/health.controller";
import { LostFoundController } from "./controllers/lost-found.controller";
import { SosController } from "./controllers/sos.controller";
import { asyncHandler } from "./middleware/async-handler";
import { errorHandler } from "./middleware/error-handler";

export interface AppControllers {
  sos: SosController;
  lostFound: LostFoundController;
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
  app.post(
    "/api/v1/rescue/sos",
    asyncHandler(controllers.sos.create)
  );
  app.patch(
    "/api/v1/rescue/sos/:id/accept",
    asyncHandler(controllers.sos.accept)
  );
  app.post(
    "/api/v1/rescue/lost-found",
    asyncHandler(controllers.lostFound.create)
  );
  app.get(
    "/api/v1/rescue/lost-found",
    asyncHandler(controllers.lostFound.searchNearby)
  );
  app.use((_req, res) => {
    res.status(404).json({ code: "NOT_FOUND", message: "Endpoint was not found" });
  });
  app.use(errorHandler);
  return app;
}
