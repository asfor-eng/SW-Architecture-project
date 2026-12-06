const test = require("node:test");
const assert = require("node:assert/strict");
const { SosService } = require("../dist/services/sos.service");

test("SOS requests are idempotent and conflicting replays are rejected", async () => {
  let record = null;
  const publications = [];
  const repository = {
    async findByIdempotencyKey(key) {
      return record?.idempotencyKey === key ? record : null;
    },
    async create(dto, idempotencyKey, reporterId) {
      record = {
        reportId: "60000000-0000-4000-8000-000000000001",
        idempotencyKey,
        reporterId,
        lat: dto.lat,
        lng: dto.lng,
        description: dto.description,
        photoKey: dto.photoKey,
        status: "OPEN",
        acceptedBy: null,
        createdAt: new Date()
      };
      return record;
    },
    matchesPayload(existing, payload) {
      return existing.lat === payload.lat &&
        existing.lng === payload.lng &&
        existing.description === payload.description &&
        existing.photoKey === payload.photoKey;
    }
  };
  const jobs = {
    async publish(name, data) {
      publications.push({ name, data });
    }
  };
  const service = new SosService(repository, jobs);
  const key = "test-idempotency-key";
  const payload = { lat: 30.0444, lng: 31.2357, description: "Injured animal" };

  const created = await service.createSos(payload, key, null);
  const replay = await service.createSos(payload, key, null);
  assert.equal(replay.reportId, created.reportId);
  assert.equal(publications.length, 1);

  await assert.rejects(
    service.createSos({ ...payload, description: "Different report" }, key, null),
    (error) => error.code === "CONFLICT"
  );
});
