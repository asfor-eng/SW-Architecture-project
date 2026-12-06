# Architecture Specification — Pet Adoption & Shelter Management Portal

> **Course:** CSE4203: Principles of Software Architecture  
> **Team:** ASA (Adham Hany, Mohamed Islam, Anas Mohamed, Yassin Tamer, Osama Mohamed Mukhtar)  
> **Scope:** Milestone 3 Architectural Prototype (conforming to Milestone 2 SAD)

---

## 1. System Overview & Quality Targets (ASRs)

The portal unifies three workflows for 4 user roles (`PUBLIC`, `SHELTER`, `MEDICAL`, `ADMIN`):
1. Centralized Adoption Directory with dynamic, species-specific animal profiles and applications
2. Lost & Found reporting with proximity mapping
3. Emergency Stray Rescue (SOS) reporting

| ASR / QAS | Requirement | Target / Acceptance Criteria |
| :--- | :--- | :--- |
| **ASR-1 (QAS-1)** | Staff add custom animal fields without code changes | New field live in `< 5 min`, `0` code changes/redeploys/downtime; `100%` of old profiles still load |
| **ASR-2 (QAS-6)** | Adopters filter animals by custom fields | `95%` of filtered queries `< 500 ms` across `10,000` profiles (`100` concurrent users) |
| **ASR-3 (QAS-3)** | Only `MEDICAL` role reads/writes medical records | `100%` of unauthorized requests blocked (`401`/`403`), `0` leaks, logged in `audit_log` within `1 s` |
| **ASR-4 (QAS-5)** | Emergency SOS reports survive server crash & 3x surge | `>= 99.9%` success, `0` lost acknowledged reports, failover `< 30 s` |
| **ASR-5 (QAS-2)** | Mobile gallery loads fast on 4G | API `< 300 ms` (95%); first `8` WebP thumbnails rendered `< 1,500 ms` |
| **QAS-4** | Map pins & proximity search (`10 km`) | `< 1,000 ms` across `5,000` active pins with map clustering |

---

## 2. Architectural Styles & Container Topology (C4 Level 2)

- **System Topology:** Client–Server (React SPA ↔ API Gateway over HTTPS/REST JSON)
- **Backend Style:** **Service-Based Architecture** — **3 coarse-grained domain services** sharing one `PostgreSQL 16 + PostGIS` instance (isolated schemas & DB users) and one `Redis 7` instance, plus a **BullMQ Background Worker** and **MinIO** object storage.
- **Intra-Service Style:** Strict **3-Layer Architecture** inside each service (`Controllers → Business Logic Services → Repositories / Adapters`).

### Containers & Tech Stack

| Container | Folder | Technology | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Web Client (SPA)** | `frontend/` | React, TypeScript, Vite, Leaflet | Dynamic form rendering from species schema, lazy-loaded WebP gallery, interactive Leaflet map |
| **API Gateway & LB** | `gateway/` | Nginx / Express Gateway | Single entry point (`/api/v1/*`), JWT verification, RBAC checks, rate limiting, `GET /health` polling every `5 s`, load balancing across Rescue replicas |
| **Adoption & Core Service** | `services/adoption-core/` | Node.js, Express, TypeScript | Auth/JWT (`bcrypt`), dynamic species fields, animal profiles (`JSONB`), paginated directory search + Redis cache-aside, adoption applications, photo upload |
| **Medical Records Service** | `services/medical-records/` | Node.js, Express, TypeScript | Medical records, health clearances, append-only `audit_log`; sends `is_cleared` boolean updates to Core |
| **Rescue & Geo Service (x2)** | `services/rescue-geo/` | Node.js, Express, TypeScript | Stateless (run as `rescue-geo-1` and `rescue-geo-2`), SOS intake (`Idempotency-Key`), rescue acceptance, lost & found, PostGIS radius queries |
| **Background Worker** | `services/worker/` | Node.js, BullMQ, TypeScript | Async WebP thumbnail resizing (Sharp → MinIO), email notifications (SendGrid/Resend or local mock), 5 km lost/found matching |
| **PostgreSQL + PostGIS** | `db/` | PostgreSQL 16 + PostGIS | 3 isolated schemas (`core`, `medical`, `rescue`) with separate DB roles |
| **Redis** | Docker image | Redis 7 (`appendonly yes`) | Cache-Aside (`GET/SET` with TTL) + BullMQ job queues |
| **Object Storage** | Docker image | MinIO (S3-compatible) | Stores `originals/` and `thumbs/` WebP images; served directly over HTTP/HTTPS |

---

## 3. Component Rules & Layer Boundaries (C4 Level 3)

### Mandatory Dependency Rule (Enforced for M3 Architecture Conformance)
Inside every backend service (`adoption-core`, `medical-records`, `rescue-geo`):
1. **`src/controllers/`** — Parse/validate HTTP requests, call `services/`, return JSON. **Never** import DB pools, Redis, or S3 SDKs.
2. **`src/services/`** — Business rules, schema validation, workflow transitions. **Only** call `repositories/` and `adapters/`.
3. **`src/repositories/` & `src/adapters/`** — The **only** layer allowed to query PostgreSQL, Redis, BullMQ, or MinIO/S3.

### Adoption & Core Service Components
- **Controllers:** `AuthController`, `SchemaController`, `AnimalController`, `ApplicationController`, `SearchController`, `PhotoController`
- **Business Services:**
  - `AuthService` — `bcrypt` password hashing, JWT issuance (`15m` expiry, contains `userId`, `role`)
  - `Profiles & Fields` (`SchemaService`, `ProfileService`) — manages `species` & `field_definitions`; validates animal `attributes` JSONB against active species fields; hides old fields (`active = false`) instead of deleting (Risk R-5)
  - `SearchService` — Cache-Aside lookup in Redis first, fallback to PostgreSQL `JSONB` + `GIN` query (`20` results per page)
  - `ApplicationService` — `PENDING → APPROVED | REJECTED`, queues notification email job
  - `PhotoService` — uploads original photo to MinIO, queues `thumbnail.resize` job in BullMQ
- **Repositories & Adapters:** `UserRepository`, `SchemaRepository`, `AnimalRepository`, `ApplicationRepository`, `CacheAdapter`, `JobPublisher`, `StorageAdapter`

---

## 4. Key Dynamic Flows (From Sequence Diagrams)

### Flow A: Emergency SOS Report with Failover (`QAS-5` / `ASR-4`)
1. API Gateway polls `GET /health` on `rescue-geo-1` and `rescue-geo-2` every **5 seconds**.
2. If `rescue-geo-1` crashes, after **3 missed checks (< 15 s)** the Gateway removes it from the active pool and routes all `/api/v1/rescue/*` traffic to `rescue-geo-2`.
3. Client sends `POST /api/v1/rescue/sos` with header `Idempotency-Key: <uuid>` and body `{ lat, lng, description }`.
4. `rescue-geo-2` checks `idempotency_key`:
   - If key exists with **same payload** → return existing `{ reportId, status }` with `201 Created` (no duplicate created).
   - If key exists with **different payload** → return `409 CONFLICT`.
   - Otherwise → insert into `rescue.sos_reports` **synchronously in PostgreSQL**, wait for commit, enqueue shelter notification job to Redis (best-effort; do not fail SOS if Redis is down), then return `201 Created`.

### Flow B: Medical Record Access Control & Audit (`QAS-3` / `ASR-3`)
1. Client sends `GET /api/v1/medical/animals/:id/records` (or `POST`) with `Authorization: Bearer <JWT>`.
2. **Missing or invalid/expired JWT:** Gateway immediately returns `401 UNAUTHENTICATED`.
3. **Valid JWT, role != `MEDICAL`:**
   - Gateway calls internal audit endpoint on `medical-records` (`POST /internal/audit`) to append `{ user_id, role, ip, endpoint, outcome: 'DENIED' }` into `medical.audit_log`.
   - Gateway returns `403 FORBIDDEN` with `{ "code": "FORBIDDEN", "message": "Role <ROLE> cannot access medical records" }` and **zero medical data**.
4. **Valid JWT, role == `MEDICAL`:**
   - Gateway forwards request (with `X-User-Id`, `X-User-Role`) to `medical-records`.
   - `medical-records` executes read/write on `medical` schema, appends `ALLOWED` to `medical.audit_log`, and returns `200 OK` / `201 Created`.

---

## 5. Data View & Ownership Rules

- **Strict Schema Isolation:** One PostgreSQL database with 3 schemas and 3 restricted DB roles (`core_user`, `medical_user`, `rescue_user`). Only `medical_user` has privileges on `medical.*`.
- **No Cross-Schema Foreign Keys:** Services store foreign entity IDs as plain `uuid` columns.
- **Medical Clearance Sync:** Core never queries `medical.*`. When `medical-records` creates/updates a clearance in `medical.health_clearances`, it notifies `adoption-core` (`PATCH /internal/animals/:id/clearance` with `{ isCleared }`), which updates `core.animals.is_cleared`.

### Schema: `core` (Owned by `adoption-core`)
- `users (id uuid PK, email text UNIQUE, password_hash text, role text CHECK (role IN ('PUBLIC','SHELTER','MEDICAL','ADMIN')), verified boolean, created_at timestamptz)`
- `shelters (id uuid PK, admin_user_id uuid FK -> users.id, name text, address text, location geography(Point, 4326))`
- `species (id uuid PK, name text UNIQUE, created_at timestamptz)`
- `field_definitions (id uuid PK, species_id uuid FK -> species.id, key text, label text, type text CHECK (type IN ('text','number','bool','enum','date')), required boolean, options jsonb, filterable boolean, active boolean DEFAULT true, version int, UNIQUE(species_id, key))`
- `animals (id uuid PK, shelter_id uuid FK -> shelters.id, species_id uuid FK -> species.id, name text, status text CHECK (status IN ('AVAILABLE','PENDING','ADOPTED')), is_cleared boolean DEFAULT false, attributes jsonb DEFAULT '{}', created_at timestamptz, updated_at timestamptz)`
  - **Index:** `CREATE INDEX idx_animals_attributes_gin ON core.animals USING GIN (attributes jsonb_path_ops);`
- `animal_photos (id uuid PK, animal_id uuid FK -> animals.id, original_key text, thumb_key text, sort_order int)`
- `applications (id uuid PK, animal_id uuid FK -> animals.id, user_id uuid FK -> users.id, answers jsonb, status text CHECK (status IN ('PENDING','APPROVED','REJECTED')), decided_by uuid, updated_at timestamptz)`

### Schema: `medical` (Owned by `medical-records`)
- `medical_records (id uuid PK, animal_id uuid, vet_id uuid, type text CHECK (type IN ('VACCINATION','TREATMENT','SURGERY','NOTE')), details text, record_date date, created_at timestamptz)`
- `health_clearances (id uuid PK, animal_id uuid, vet_id uuid, cleared boolean, issued_at timestamptz, valid_until date)`
- `audit_log (id bigserial PK, user_id uuid, role text, ip inet, endpoint text, outcome text CHECK (outcome IN ('ALLOWED','DENIED')), created_at timestamptz DEFAULT now())` — **append-only** (no UPDATE/DELETE permissions)

### Schema: `rescue` (Owned by `rescue-geo`)
- `sos_reports (id uuid PK, reporter_id uuid NULL, idempotency_key text UNIQUE NOT NULL, location geography(Point, 4326) NOT NULL, description text NOT NULL, photo_key text, status text CHECK (status IN ('OPEN','ACCEPTED','CLOSED')) DEFAULT 'OPEN', accepted_by uuid, created_at timestamptz DEFAULT now())`
  - **Index:** `CREATE INDEX idx_sos_location_gist ON rescue.sos_reports USING GIST (location);`
- `lost_found (id uuid PK, kind text CHECK (kind IN ('LOST','FOUND')), owner_id uuid, species_id uuid, description text, location geography(Point, 4326) NOT NULL, photo_key text, status text CHECK (status IN ('ACTIVE','RESOLVED')) DEFAULT 'ACTIVE', created_at timestamptz DEFAULT now())`
  - **Index:** `CREATE INDEX idx_lost_found_location_gist ON rescue.lost_found USING GIST (location);`
- `kennel_capacity (shelter_id uuid PK, total int, occupied int, updated_at timestamptz)`

---

## 6. REST API Contracts (`/api/v1`) & Error Handling

### Main Endpoints

| Service | Method & Path | Allowed Roles | Description |
| :--- | :--- | :--- | :--- |
| Core | `POST /api/v1/core/auth/register` | Anyone | Register account |
| Core | `POST /api/v1/core/auth/login` | Anyone | Login and return JWT (`15m`) |
| Core | `GET /api/v1/core/species/:id/schema` | Anyone | Active field definitions for dynamic UI form |
| Core | `POST /api/v1/core/species/:id/fields` | `SHELTER`, `ADMIN` | Add a custom field to a species (`ASR-1`) |
| Core | `GET /api/v1/core/animals?species=&attr.<key>=&page=` | Anyone | Search & filter adoptable pets (`20` per page, `ASR-2`) |
| Core | `POST /api/v1/core/animals` | `SHELTER` | Create animal profile (validates `attributes` against species fields) |
| Core | `PATCH /api/v1/core/animals/:id` | `SHELTER` | Update animal profile |
| Core | `POST /api/v1/core/animals/:id/photos` | `SHELTER` | Upload pet photo → MinIO + queue WebP resize |
| Core | `POST /api/v1/core/applications` | `PUBLIC` | Submit adoption application |
| Core | `PATCH /api/v1/core/applications/:id/status` | `SHELTER` | Approve/reject application + queue email |
| Medical | `GET /api/v1/medical/animals/:id/records` | `MEDICAL` | Read animal medical history (all attempts logged) |
| Medical | `POST /api/v1/medical/animals/:id/records` | `MEDICAL` | Log vaccination/treatment/clearance + sync `is_cleared` to Core |
| Rescue | `POST /api/v1/rescue/sos` | Anyone (rate-limited) | Submit emergency SOS with `Idempotency-Key` (`ASR-4`) |
| Rescue | `PATCH /api/v1/rescue/sos/:id/accept` | `SHELTER` | Accept open rescue task (returns `409` if already accepted) |
| Rescue | `POST /api/v1/rescue/lost-found` | `PUBLIC`, `SHELTER` | Post lost or found report + queue 5 km match job |
| Rescue | `GET /api/v1/rescue/lost-found?lat=&lng=&radiusKm=` | Anyone | Spatial radius query (`QAS-4`) |
| All | `GET /health` | Internal / Gateway | Health check for failover |

### Standardized Error Response
Never return stack traces or restricted data:
```json
{
  "code": "FORBIDDEN",
  "message": "Role SHELTER cannot read medical records"
}
```
Error codes:
- `400` `VALIDATION_FAILED`
- `401` `UNAUTHENTICATED`
- `403` `FORBIDDEN`
- `404` `NOT_FOUND`
- `409` `CONFLICT`
- `429` `TOO_MANY_REQUESTS`
- `503` `UNAVAILABLE`

### BullMQ Background Jobs (Redis)
1. `thumbnail.resize` — fetch original from MinIO, generate WebP thumbnail (`sharp`), upload to `thumbs/`, update `core.animal_photos.thumb_key`.
2. `email.send` — send adoption status or proximity alert via SendGrid/Resend (or console/mailhog mock in local demo), retry up to `5` times with exponential backoff.
3. `proximity.match` — on new `FOUND` report, query active `LOST` reports within `5 km` using `ST_DWithin` and enqueue `email.send` alerts.

---

## 7. Deployment & Milestone 3 Prototype Checklist

- **Single run command:** `docker compose up --build`
- **Local Docker Compose containers:**
  - `frontend` (1), `gateway` (1), `adoption-core` (1), `medical-records` (1), `rescue-geo-1` (1), `rescue-geo-2` (1), `worker` (1), `postgres` (1), `redis` (1), `minio` (1)
- **Automated Tests & Quality Evidence required in M3:**
  - Unit tests per service + cross-boundary integration test (e.g., Gateway → Core/Medical/Rescue → PostgreSQL)
  - Conformance check verifying `controllers/` never import `pg`, `redis`, or `minio`
  - Measurable QAS evidence scripts (e.g., `k6` load test for `10,000` profiles `< 500 ms` [`QAS-6`], fault-injection killing `rescue-geo-1` during SOS surge with `0` lost reports [`QAS-5`], security test suite asserting `100%` `401`/`403` + audit logs [`QAS-3`], or timed custom-field addition [`QAS-1`]).
