import { Pool } from "pg";
import { createApp } from "./app";
import { CoreSyncAdapter } from "./adapters/core-sync.adapter";
import { HealthController } from "./controllers/health.controller";
import { InternalAuditController } from "./controllers/internal-audit.controller";
import { MedicalController } from "./controllers/medical.controller";
import { AuditRepository } from "./repositories/audit.repository";
import { MedicalRepository } from "./repositories/medical.repository";
import { AuditService } from "./services/audit.service";
import { HealthService } from "./services/health.service";
import { MedicalService } from "./services/medical.service";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be configured`);
  }
  return value;
}

const databaseUrl = process.env.MEDICAL_DATABASE_URL ?? requiredEnvironment("DATABASE_URL");
const coreServiceUrl =
  process.env.CORE_SERVICE_URL ?? "http://adoption-core:3000";

async function start(): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  // Supabase's pooler closes idle connections; without this listener the process crashes.
  pool.on("error", (error) => console.error("medical-records database connection error", error.message));
  const identity = await pool.query<{ current_user: string }>(
    "SELECT current_user"
  );
  if (identity.rows[0]?.current_user !== "medical_user") {
    await pool.end();
    throw new Error("medical-records must connect using the medical_user role");
  }

  const medicalRepository = new MedicalRepository(pool);
  const auditRepository = new AuditRepository(pool);
  const auditService = new AuditService(auditRepository);
  const medicalService = new MedicalService(
    medicalRepository,
    auditRepository,
    new CoreSyncAdapter(coreServiceUrl)
  );
  const app = createApp({
    medical: new MedicalController(medicalService),
    audit: new InternalAuditController(auditService),
    health: new HealthController(new HealthService(medicalRepository))
  });

  const port = Number(process.env.PORT ?? 3000);
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`medical-records listening on ${port}`);
  });

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    server.close(() => {
      void pool.end().catch((error: unknown) => {
        console.error("medical-records shutdown failed", error);
        process.exitCode = 1;
      });
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

void start().catch((error: unknown) => {
  console.error("medical-records failed to start", error);
  process.exitCode = 1;
});
