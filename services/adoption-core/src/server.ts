import { Pool } from "pg";
import { Client as MinioClient } from "minio";
import Redis from "ioredis";
import { createApp } from "./app";
import { CacheAdapter } from "./adapters/cache.adapter";
import { JobPublisher } from "./adapters/job-publisher.adapter";
import { StorageAdapter } from "./adapters/storage.adapter";
import { ApplicationController } from "./controllers/application.controller";
import { AnimalController } from "./controllers/animal.controller";
import { AuthController } from "./controllers/auth.controller";
import { InternalAnimalController } from "./controllers/internal-animal.controller";
import { PhotoController } from "./controllers/photo.controller";
import { SchemaController } from "./controllers/schema.controller";
import { SearchController } from "./controllers/search.controller";
import { AnimalRepository } from "./repositories/animal.repository";
import { ApplicationRepository } from "./repositories/application.repository";
import { SchemaRepository } from "./repositories/schema.repository";
import { UserRepository } from "./repositories/user.repository";
import { ApplicationService } from "./services/application.service";
import { AuthService } from "./services/auth.service";
import { PhotoService } from "./services/photo.service";
import { ProfileService } from "./services/profile.service";
import { SchemaService } from "./services/schema.service";
import { SearchService } from "./services/search.service";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be configured`);
  }
  return value;
}

const databaseUrl = process.env.CORE_DATABASE_URL ?? requiredEnvironment("DATABASE_URL");
const redisUrl = requiredEnvironment("REDIS_URL");
const jwtSecret = requiredEnvironment("JWT_SECRET");

async function start(): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  // Supabase's pooler closes idle connections; without this listener the process crashes.
  pool.on("error", (error) => console.error("adoption-core database connection error", error.message));
  const redis = new Redis(redisUrl);
  redis.on("error", (error) => console.error("adoption-core Redis error", error));
  try {
    await Promise.all([pool.query("SELECT 1"), redis.ping()]);
  } catch (error) {
    redis.disconnect();
    await pool.end();
    throw error;
  }

  const minio = new MinioClient({
    endPoint: process.env.MINIO_ENDPOINT ?? "minio",
    port: Number(process.env.MINIO_PORT ?? 9000),
    useSSL: process.env.MINIO_USE_SSL === "true",
    accessKey: process.env.MINIO_ROOT_USER ?? "minioadmin",
    secretKey: process.env.MINIO_ROOT_PASSWORD ?? "minio_dev_password"
  });
  const users = new UserRepository(pool);
  const schemas = new SchemaRepository(pool);
  const animals = new AnimalRepository(pool);
  const applications = new ApplicationRepository(pool);
  const cache = new CacheAdapter(redis);
  const jobs = new JobPublisher(redisUrl);
  const storage = new StorageAdapter(minio, process.env.MINIO_BUCKET ?? "pets");

  const profileService = new ProfileService(animals, schemas, cache);
  const controllers = {
    auth: new AuthController(new AuthService(users, jwtSecret)),
    schemas: new SchemaController(new SchemaService(schemas, cache)),
    animals: new AnimalController(profileService),
    search: new SearchController(new SearchService(animals, schemas, cache)),
    applications: new ApplicationController(
      new ApplicationService(applications, jobs, cache)
    ),
    photos: new PhotoController(new PhotoService(animals, storage, jobs)),
    internalAnimals: new InternalAnimalController(profileService)
  };
  const app = createApp(controllers);
  const port = Number(process.env.PORT ?? 3000);
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`adoption-core listening on ${port}`);
  });

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    server.close(() => {
      void Promise.all([redis.quit(), pool.end(), jobs.close()]).catch((error) => {
        console.error("adoption-core shutdown failed", error);
        process.exitCode = 1;
      });
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

void start().catch((error: unknown) => {
  console.error("adoption-core failed to start", error);
  process.exitCode = 1;
});
