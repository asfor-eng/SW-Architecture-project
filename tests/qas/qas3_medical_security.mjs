import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  apiRequest,
  login,
  poolFor
} from "./helpers.mjs";

const medicalPool = poolFor(
  process.env.MEDICAL_DATABASE_URL,
  "postgres://medical_user:medical_dev_password@localhost:5432/pet_portal"
);
const animalId =
  process.env.QAS_ANIMAL_ID ?? randomUUID();
const endpoint = `/api/v1/medical/animals/${animalId}/records`;

try {
  const before = await medicalPool.query(
    "SELECT COALESCE(MAX(id), 0)::text AS max_id FROM medical.audit_log"
  );
  const actors = [
    { role: "UNAUTHENTICATED", token: null, status: 401 },
    { role: "PUBLIC", token: (await login("PUBLIC")).token, status: 403 },
    { role: "SHELTER", token: (await login("SHELTER")).token, status: 403 },
    { role: "ADMIN", token: (await login("ADMIN")).token, status: 403 }
  ];
  for (const actor of actors) {
    for (const method of ["GET", "POST"]) {
      const requestStartedAt = Date.now();
      const { response, payload } = await apiRequest(endpoint, {
        token: actor.token,
        method,
        ...(method === "POST"
          ? {
              body: {
                type: "NOTE",
                details: "QAS-3 denied-write probe",
                recordDate: new Date().toISOString().slice(0, 10)
              }
            }
          : {})
      });
      assert.equal(
        response.status,
        actor.status,
        `${actor.role} ${method} returned ${response.status}: ${JSON.stringify(payload)}`
      );
      assert.ok(
        ["UNAUTHENTICATED", "FORBIDDEN"].includes(payload?.code),
        `${actor.role} ${method} must return a standard authorization error`
      );
      assert.ok(
        Date.now() - requestStartedAt < 1000,
        `${actor.role} ${method} denial took longer than 1 second`
      );
      assert.equal("records" in (payload ?? {}), false, "denial must not contain records");
      assert.equal(
        "latestClearance" in (payload ?? {}),
        false,
        "denial must not contain health clearance data"
      );
    }
  }

  const after = await medicalPool.query(
    `SELECT count(*)::int AS count
     FROM medical.audit_log
     WHERE outcome = 'DENIED' AND endpoint = $2 AND id > $1::bigint`,
    [before.rows[0].max_id, endpoint]
  );
  const expected = actors.length * 2;
  assert.equal(after.rows[0].count, expected, `Expected ${expected} DENIED audit rows`);
  console.log(`QAS-3 passed: ${expected}/${expected} denied attempts audited without data.`);
} finally {
  await medicalPool.end();
}
