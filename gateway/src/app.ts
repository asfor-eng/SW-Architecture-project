import express, { Express, Request, Response } from "express";
import { AuthenticatedUser, verifyRequest } from "./auth";
import { sendError } from "./errors";
import { IpRateLimiter } from "./ip-rate-limiter";
import { proxyRequest } from "./proxy";
import { matchPolicy } from "./route-policy";
import { RescueHealthPool } from "./rescue-health-pool";

export interface GatewayConfig {
  jwtSecret: string;
  medicalRecordsUrl: string;
  adoptionCoreUrl: string;
  minioUrl?: string;
  minioBucket?: string;
  rescuePool: RescueHealthPool;
  sosRateLimitPerMinute: number;
}

function isMedicalPath(path: string): boolean {
  return /^\/api\/v1\/medical(?:\/|$)/.test(path);
}

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

async function auditDenied(
  req: Request,
  user: AuthenticatedUser | null,
  medicalRecordsUrl: string
): Promise<void> {
  try {
    const response = await fetch(
      `${medicalRecordsUrl.replace(/\/+$/, "")}/internal/audit`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-token": process.env.INTERNAL_TOKEN ?? ""
        },
        body: JSON.stringify({
          userId: user?.userId ?? null,
          role: user?.role ?? "UNKNOWN",
          ip: clientIp(req),
          endpoint: req.originalUrl,
          outcome: "DENIED"
        }),
        signal: AbortSignal.timeout(1000)
      }
    );
    if (!response.ok) {
      console.error("medical denial audit endpoint returned", response.status);
    }
    await response.body?.cancel();
  } catch (error) {
    console.error("medical denial audit request failed", error);
  }
}

function unauthorized(res: Response): void {
  sendError(res, 401, "UNAUTHENTICATED", "A valid bearer token is required");
}

export function createGateway(config: GatewayConfig): {
  app: Express;
  close: () => void;
} {
  const app = express();
  const rateLimiter = new IpRateLimiter(config.sosRateLimitPerMinute, 60_000);
  app.disable("x-powered-by");
  // Behind a hosting proxy, use the real client IP for SOS rate limiting.
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));

  // Lets the separately hosted UI (CORS_ORIGINS, comma-separated) call the API from the browser.
  const corsOrigins = (process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (origin && corsOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,Idempotency-Key");
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith("/media/")) {
      next();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendError(res, 404, "NOT_FOUND", "Media object was not found");
      return;
    }
    const objectKey = req.path.slice("/media/".length);
    if (!/^thumbs\/[0-9a-f-]+\.webp$/i.test(objectKey)) {
      sendError(res, 404, "NOT_FOUND", "Media object was not found");
      return;
    }
    const bucket = config.minioBucket ?? "pets";
    proxyRequest(
      req,
      res,
      config.minioUrl ?? "http://minio:9000",
      null,
      `/${bucket}/${objectKey}`
    );
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith("/api/v1/")) {
      next();
      return;
    }

    void (async () => {
      const medical = isMedicalPath(req.path);
      const policy = matchPolicy(req.method, req.path);
      if (!medical && !policy) {
        sendError(res, 404, "NOT_FOUND", "Endpoint was not found");
        return;
      }

      const authentication = verifyRequest(req, config.jwtSecret);
      const user = authentication.present ? authentication.user : null;
      if (
        (authentication.present && user === null) ||
        (!authentication.present &&
          (medical || policy?.allowAnonymous === false))
      ) {
        if (medical) await auditDenied(req, null, config.medicalRecordsUrl);
        unauthorized(res);
        return;
      }

      if (medical && user?.role !== "MEDICAL") {
        await auditDenied(req, user, config.medicalRecordsUrl);
        sendError(
          res,
          403,
          "FORBIDDEN",
          `Role ${user?.role ?? "UNKNOWN"} cannot access medical records`
        );
        return;
      }

      if (
        policy?.roles &&
        (!user || !policy.roles.includes(user.role))
      ) {
        sendError(
          res,
          403,
          "FORBIDDEN",
          `Role ${user?.role ?? "UNKNOWN"} cannot access this endpoint`
        );
        return;
      }

      const rescueSos =
        req.method === "POST" && req.path === "/api/v1/rescue/sos";
      if (rescueSos && !rateLimiter.allow(clientIp(req))) {
        sendError(
          res,
          429,
          "TOO_MANY_REQUESTS",
          "Too many SOS requests; try again later"
        );
        return;
      }

      let target: string | null = null;
      if (medical) {
        target = config.medicalRecordsUrl;
      } else if (req.path.startsWith("/api/v1/core/")) {
        target = config.adoptionCoreUrl;
      } else if (req.path.startsWith("/api/v1/rescue/")) {
        target = config.rescuePool.choose();
        if (!target) {
          sendError(res, 503, "UNAVAILABLE", "Rescue services are unavailable");
          return;
        }
      }
      if (!target) {
        sendError(res, 404, "NOT_FOUND", "Endpoint was not found");
        return;
      }
      proxyRequest(req, res, target, user);
    })().catch((error: unknown) => {
      console.error("gateway request failed", error);
      if (!res.headersSent) {
        sendError(res, 503, "UNAVAILABLE", "The requested service is unavailable");
      } else {
        res.destroy();
      }
    });
  });

  app.use((_req, res) => {
    sendError(res, 404, "NOT_FOUND", "Endpoint was not found");
  });

  return {
    app,
    close: () => rateLimiter.close()
  };
}
