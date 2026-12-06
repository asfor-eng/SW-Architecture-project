import { Queue, Worker, Job } from "bullmq";
import express from "express";
import IORedis from "ioredis";
import { Client as MinioClient } from "minio";
import { Pool } from "pg";
import { createJobProcessor } from "./handlers/job-processor";
import { CoreRepository } from "./repositories/core.repository";
import { RescueRepository } from "./repositories/rescue.repository";
import { EmailDeliveryAdapter } from "./adapters/email-delivery.adapter";
import { MinioAdapter } from "./adapters/minio.adapter";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be configured`);
  }
  return value;
}

const coreDatabaseUrl = requiredEnvironment("DATABASE_URL");
const rescueDatabaseUrl = requiredEnvironment("RESCUE_DATABASE_URL");
const redisUrl = requiredEnvironment("REDIS_URL");
const bucket = process.env.MINIO_BUCKET ?? "pets";

async function assertRole(pool: Pool, expectedRole: string): Promise<void> {
  const result = await pool.query<{ current_user: string }>("SELECT current_user");
  if (result.rows[0]?.current_user !== expectedRole) {
    throw new Error(`worker database connection must use ${expectedRole}`);
  }
}

async function ensureBucketWithRetry(storage: MinioAdapter): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      await storage.ensureBucket();
      return;
    } catch (error) {
      lastError = error;
      console.warn("worker waiting for MinIO", { attempt, error });
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw lastError;
}

async function start(): Promise<void> {
  const corePool = new Pool({ connectionString: coreDatabaseUrl });
  const rescuePool = new Pool({ connectionString: rescueDatabaseUrl });
  let redis: IORedis | undefined;
  let queue: Queue | undefined;
  let worker: Worker | undefined;
  let server: ReturnType<express.Express["listen"]> | undefined;

  try {
    await Promise.all([
      assertRole(corePool, "core_user"),
      assertRole(rescuePool, "rescue_user")
    ]);

    redis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    redis.on("error", (error) => console.error("worker Redis error", error));
    await redis.ping();
    queue = new Queue("pet-portal", {
      connection: redis,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: 1000
      }
    });

    const minio = new MinioClient({
      endPoint: process.env.MINIO_ENDPOINT ?? "minio",
      port: Number(process.env.MINIO_PORT ?? 9000),
      useSSL: process.env.MINIO_USE_SSL === "true",
      accessKey: process.env.MINIO_ROOT_USER ?? "minioadmin",
      secretKey: process.env.MINIO_ROOT_PASSWORD ?? "minio_dev_password"
    });
    const storage = new MinioAdapter(minio, bucket);
    await ensureBucketWithRetry(storage);

    const processor = createJobProcessor({
      core: new CoreRepository(corePool),
      rescue: new RescueRepository(rescuePool),
      storage,
      email: new EmailDeliveryAdapter({
        from: process.env.EMAIL_FROM,
        resendApiKey: process.env.RESEND_API_KEY,
        sendGridApiKey: process.env.SENDGRID_API_KEY
      }),
      queue
    });
    const workerRedis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    workerRedis.on("error", (error) => console.error("worker consumer Redis error", error));
    worker = new Worker("pet-portal", (job: Job) => processor(job), {
      connection: workerRedis,
      concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5)
    });
    worker.on("failed", (job, error) => {
      console.error("background job failed", {
        jobId: job?.id,
        name: job?.name,
        attemptsMade: job?.attemptsMade,
        error: error.message
      });
    });
    worker.on("completed", (job) => {
      console.info("background job completed", { jobId: job.id, name: job.name });
    });

    const app = express();
    app.disable("x-powered-by");
    app.get("/health", async (_req, res) => {
      try {
        await Promise.all([
          corePool.query("SELECT 1"),
          rescuePool.query("SELECT 1"),
          redis?.ping(),
          storage.ensureBucket()
        ]);
        res.status(200).json({ status: "ok" });
      } catch {
        res.status(503).json({
          code: "UNAVAILABLE",
          message: "Worker dependencies are unavailable"
        });
      }
    });

    const port = Number(process.env.PORT ?? 3000);
    server = app.listen(port, "0.0.0.0", () => {
      console.log(`worker listening on ${port}`);
    });

    let stopping = false;
    const shutdown = (): void => {
      if (stopping) return;
      stopping = true;
      server?.close(() => {
        void Promise.allSettled([
          worker?.close(),
          queue?.close(),
          redis?.quit(),
          corePool.end(),
          rescuePool.end()
        ]);
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  } catch (error) {
    await Promise.allSettled([
      worker?.close(),
      queue?.close(),
      redis?.quit(),
      corePool.end(),
      rescuePool.end()
    ]);
    throw error;
  }
}

void start().catch((error: unknown) => {
  console.error("worker failed to start", error);
  process.exitCode = 1;
});
