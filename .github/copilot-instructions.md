# Architecture instructions

Follow `ARCHITECTURE_SPEC.md` as the source of truth for the Pet Adoption & Shelter Management Portal.

- Use a service-based architecture with exactly three domain services: `services/adoption-core`, `services/medical-records`, and stateless `services/rescue-geo` (run as `rescue-geo-1` and `rescue-geo-2`).
- Keep the supporting containers separate: gateway, `services/worker`, frontend, PostgreSQL/PostGIS, Redis, and MinIO. The gateway is the sole public API entry point on port 8080 under `/api/v1/*`, and is responsible for JWT/RBAC checks and rescue replica health checks/load balancing at 5-second intervals.
- In each domain service, preserve the strict dependency direction: `src/controllers/` → `src/services/` → `src/repositories/` and `src/adapters/`. Controllers only call services. Services only call repositories and adapters. Controllers must never import database, Redis, BullMQ, or MinIO/AWS SDK clients.
- Use one PostgreSQL database with `core`, `medical`, and `rescue` schemas and separate least-privilege `core_user`, `medical_user`, and `rescue_user` roles. Only the medical service role may access `medical.*`; do not create cross-schema foreign keys.
- Preserve the required JSONB GIN and PostGIS GiST indexes and the unique SOS idempotency key constraint documented in Section 5.
- Keep rescue-geo stateless. Do not add business endpoints until explicitly requested.
