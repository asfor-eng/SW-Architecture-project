import { createGateway } from "./app";
import { RescueHealthPool } from "./rescue-health-pool";

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error("JWT_SECRET must be configured");
}
const sosRateLimitPerMinute = Number(process.env.SOS_RATE_LIMIT_PER_MINUTE ?? 10);
if (!Number.isSafeInteger(sosRateLimitPerMinute) || sosRateLimitPerMinute < 1) {
  throw new Error("SOS_RATE_LIMIT_PER_MINUTE must be a positive integer");
}
const rescueUrls = (process.env.RESCUE_GEO_URLS ??
  "http://rescue-geo-1:3000,http://rescue-geo-2:3000")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
const rescuePool = new RescueHealthPool(rescueUrls);
rescuePool.start();
const { app, close } = createGateway({
  jwtSecret,
  medicalRecordsUrl: process.env.MEDICAL_RECORDS_URL ?? "http://medical-records:3000",
  adoptionCoreUrl: process.env.ADOPTION_CORE_URL ?? "http://adoption-core:3000",
  minioUrl: process.env.MINIO_URL ?? "http://minio:9000",
  minioBucket: process.env.MINIO_BUCKET ?? "pets",
  rescuePool,
  sosRateLimitPerMinute
});

const port = Number(process.env.PORT ?? 8080);
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`gateway listening on ${port}`);
});

function shutdown(): void {
  close();
  rescuePool.stop();
  server.close(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
