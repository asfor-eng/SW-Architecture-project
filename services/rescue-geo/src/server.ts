import { Pool } from "pg";
import { createApp } from "./app";
import { GeocodingAdapter } from "./adapters/geocoding.adapter";
import { JobPublisher } from "./adapters/job-publisher.adapter";
import { HealthController } from "./controllers/health.controller";
import { LostFoundController } from "./controllers/lost-found.controller";
import { SosController } from "./controllers/sos.controller";
import { LostFoundRepository } from "./repositories/lost-found.repository";
import { SosRepository } from "./repositories/sos.repository";
import { HealthService } from "./services/health.service";
import { LostFoundService } from "./services/lost-found.service";
import { SosService } from "./services/sos.service";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be configured`);
  }
  return value;
}

const databaseUrl = process.env.RESCUE_DATABASE_URL ?? requiredEnvironment("DATABASE_URL");
const redisUrl = requiredEnvironment("REDIS_URL");

async function start(): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  // Supabase's pooler closes idle connections; without this listener the process crashes.
  pool.on("error", (error) => console.error("rescue-geo database connection error", error.message));
  const identity = await pool.query<{ current_user: string }>(
    "SELECT current_user"
  );
  if (identity.rows[0]?.current_user !== "rescue_user") {
    await pool.end();
    throw new Error("rescue-geo must connect using the rescue_user role");
  }

  const sosRepository = new SosRepository(pool);
  const lostFoundRepository = new LostFoundRepository(pool);
  const jobs = new JobPublisher(redisUrl);
  const geocoding = new GeocodingAdapter(
    process.env.NOMINATIM_URL ??
      "https://nominatim.openstreetmap.org/search",
    process.env.NOMINATIM_USER_AGENT ??
      "pet-portal-prototype/0.1 (local-demo)"
  );
  const app = createApp({
    sos: new SosController(new SosService(sosRepository, jobs)),
    lostFound: new LostFoundController(
      new LostFoundService(lostFoundRepository, jobs, geocoding)
    ),
    health: new HealthController(
      new HealthService(sosRepository, lostFoundRepository)
    )
  });

  const port = Number(process.env.PORT ?? 3000);
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`rescue-geo listening on ${port}`);
  });

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    server.close(() => {
      void Promise.allSettled([pool.end(), jobs.close()]);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

void start().catch((error: unknown) => {
  console.error("rescue-geo failed to start", error);
  process.exitCode = 1;
});
