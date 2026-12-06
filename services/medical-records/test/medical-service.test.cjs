const test = require("node:test");
const assert = require("node:assert/strict");
const { MedicalService } = require("../dist/services/medical.service");

test("medical clearance records are audited and synced to core", async () => {
  const auditEntries = [];
  const syncs = [];
  const medical = {
    async addRecord(record, clearance) {
      return {
        record: { id: "record-1", ...record },
        clearance: { cleared: clearance.cleared, valid_until: clearance.validUntil }
      };
    }
  };
  const audits = {
    async append(entry) {
      auditEntries.push(entry);
    }
  };
  const coreSync = {
    async updateClearance(animalId, isCleared) {
      syncs.push([animalId, isCleared]);
    }
  };
  const service = new MedicalService(medical, audits, coreSync);
  const animalId = "50000000-0000-4000-8000-000000000001";
  const actor = {
    userId: "10000000-0000-4000-8000-000000000003",
    role: "MEDICAL",
    ip: "127.0.0.1",
    endpoint: `/api/v1/medical/animals/${animalId}/records`
  };

  const result = await service.addAnimalRecord(
    animalId,
    {
      type: "NOTE",
      details: "Routine exam",
      recordDate: "2026-12-06",
      clearance: { cleared: true, validUntil: "2027-12-06" }
    },
    actor
  );

  assert.equal(result.record.id, "record-1");
  assert.deepEqual(syncs, [[animalId, true]]);
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].outcome, "ALLOWED");
  assert.equal(auditEntries[0].role, "MEDICAL");
});
