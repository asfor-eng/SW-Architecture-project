# Pet Adoption & Shelter Management Portal

Milestone 3 architectural prototype for the Pet Adoption & Shelter Management Portal. It supports adoption discovery and applications, medical records and clearances, lost-and-found reporting, and emergency rescue SOS intake.

## Architecture

The backend is a service-based system with exactly three domain services:

- **Adoption & Core** (`services/adoption-core`): identity, species schemas, animal profiles, search, applications, and photo intake.
- **Medical Records** (`services/medical-records`): medical history, health clearances, access auditing, and clearance synchronization to Adoption & Core.
- **Rescue & Geo** (`services/rescue-geo`): stateless SOS and lost-and-found workflows, deployed as `rescue-geo-1` and `rescue-geo-2`.

The supporting containers remain separate: the API gateway, BullMQ worker, React/Vite frontend, PostgreSQL 16 with PostGIS, Redis 7, and MinIO. The gateway is the only public API entry point (`/api/v1/*`, port 8080); it verifies JWTs, enforces RBAC, rate-limits SOS intake, and health-checks/load-balances the rescue replicas every five seconds.

Each domain service follows `src/controllers/ → src/services/ → src/repositories/` and `src/adapters/`. One PostgreSQL database contains `core`, `medical`, and `rescue` schemas, accessed through separate `core_user`, `medical_user`, and `rescue_user` roles. Only Medical Records accesses `medical.*`; services exchange clearance state over HTTP, not cross-schema queries. See [ARCHITECTURE_SPEC.md](ARCHITECTURE_SPEC.md) and [.github/copilot-instructions.md](.github/copilot-instructions.md) for the authoritative rules and data model.

## Prerequisites and startup

- Docker Engine and Docker Compose v2 (`docker compose`)
- Node.js 20 or newer and npm
- Optional: [k6](https://k6.io/) for the k6 version of QAS-6

Copy `.env.example` to `.env`, then start the complete stack from the repository root:

```sh
cp .env.example .env
docker compose up --build
```

PostgreSQL initialization and demo data run on the first startup of the `postgres-data` volume. The initialization script creates all three schemas, restricted roles, required GIN/GiST indexes, and the demo shelter/users. To re-run initialization from scratch, stop the stack and remove only this project's `postgres-data` volume; this deletes local database contents.

## Local URLs and ports

| Component | URL / port | Notes |
| --- | --- | --- |
| Frontend | <http://localhost:5173> | Vite preview, proxies `/api/v1` and `/media` through the gateway |
| API Gateway | <http://localhost:8080> | Sole public API entry point; `GET /health` |
| PostgreSQL/PostGIS | `localhost:5432` | Database `pet_portal` |
| Redis | `localhost:6379` | Cache and BullMQ |
| MinIO S3 API | <http://localhost:9000> | Object storage |
| MinIO Console | <http://localhost:9001> | Default local login: `minioadmin` / `minio_dev_password` |

Adoption & Core, Medical Records, Rescue & Geo, and the worker are internal Compose services on port 3000; clients should access APIs through the gateway.

## Demo accounts

The four seeded users share the local prototype password `DemoPassword123!`:

| Role | Email |
| --- | --- |
| PUBLIC | `public@example.test` |
| SHELTER | `shelter@example.test` |
| MEDICAL | `medical@example.test` |
| ADMIN | `admin@example.test` |

These are local demo credentials, not production credentials.

## Tests

Install the root tooling dependency and install each service's package dependencies once if they are not already present:

```sh
npm install
npm install --prefix gateway
npm install --prefix services/adoption-core
npm install --prefix services/medical-records
npm install --prefix services/rescue-geo
npm install --prefix services/worker
```

Run the static architecture boundary check and all backend unit tests:

```sh
npm run test:conformance
npm run test:unit
```

The cross-service integration test uses the running Compose stack and demo users:

```sh
docker compose up -d --build
npm run test:integration
```

If the gateway is not reachable, the integration test reports a skip and explains that Compose must be started first.

## Quality-attribute evidence

The QAS scripts target the local Compose stack. They use the default local database URLs and gateway URL; set `CORE_DATABASE_URL`, `MEDICAL_DATABASE_URL`, `RESCUE_DATABASE_URL`, or `GATEWAY_URL` to override them.

**QAS-1 — live schema changes:** Adds a uniquely named optional Dog field, creates/searches a profile using it, and confirms a profile created before the schema change still loads.

```sh
npm run qas:q1
```

**QAS-3 — medical authorization and audit:** Exercises GET and POST with no token and PUBLIC, SHELTER, and ADMIN tokens; verifies all denials have no medical payload and all eight attempts are audited.

```sh
npm run qas:q3
```

**QAS-5 — rescue failover:** Start a continuous SOS run, then stop `rescue-geo-1` from another terminal. The test measures stable recovery and checks every acknowledged report in PostgreSQL. The default gateway limit is 10 SOS requests/minute; for this load test, set `SOS_RATE_LIMIT_PER_MINUTE=120` in `.env` and recreate the gateway before starting. The script can instead stop and restart the replica itself with `--stop-replica`.

```sh
docker compose up -d --force-recreate gateway
npm run qas:q5
# In another terminal, while the script is running:
docker compose stop rescue-geo-1
# After the test, if you stopped it manually:
docker compose up -d rescue-geo-1
```

Or run the controlled stop/restore from the script:

```sh
npm run qas:q5 -- --stop-replica
```

**QAS-6 — 10,000-profile filtered search:** Seed deterministic Dog and Bird profiles, run the Node fallback at 100 concurrent users, and clean only those seeded IDs when finished. The fallback asserts the p95 target of less than 500 ms.

```sh
npm run qas:seed
npm run qas:q6
npm run qas:seed:clean
```

For k6, the equivalent script uses 100 VUs, a 30-second run, and a `p(95)<500` threshold:

```sh
npm run qas:q6:k6
```

The load tests filter Dog profiles by the seeded, filterable `breed` field (`Golden Retriever`). Seed and cleanup commands connect as `core_user`; QAS-3 connects as `medical_user`; QAS-5 reads acknowledgements as `rescue_user`.
