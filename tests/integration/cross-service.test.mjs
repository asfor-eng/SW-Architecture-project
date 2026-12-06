import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  apiRequest,
  baseUrl,
  dateUtcDaysFromNow,
  demoShelterId,
  dogSpeciesId,
  login,
  todayUtc
} from "../qas/helpers.mjs";

test("gateway routes adoption, medical clearance sync, and idempotent SOS flows", {
  timeout: 120000
}, async (t) => {
  try {
    const health = await fetch(
      `${baseUrl}/health`,
      { signal: AbortSignal.timeout(2000) }
    );
    if (!health.ok) throw new Error(`Gateway /health returned ${health.status}`);
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.cause?.code || error?.name === "TypeError") {
      t.skip("Start Docker Compose before running the cross-service integration test.");
      return;
    }
    throw error;
  }

  const shelter = await login("SHELTER");
  const publicUser = await login("PUBLIC");
  const medical = await login("MEDICAL");
  const speciesId = dogSpeciesId();
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const fieldKey = `it_${suffix}`;
  const fieldValue = `integration-${suffix}`;

  const field = await apiRequest(`/api/v1/core/species/${speciesId}/fields`, {
    method: "POST",
    token: shelter.token,
    body: {
      key: fieldKey,
      label: `Integration field ${suffix}`,
      type: "text",
      required: false,
      filterable: true
    }
  });
  assert.equal(field.response.status, 201, JSON.stringify(field.payload));

  const createdAnimal = await apiRequest("/api/v1/core/animals", {
    method: "POST",
    token: shelter.token,
    body: {
      shelterId: demoShelterId,
      speciesId,
      name: `Integration animal ${suffix}`,
      attributes: { [fieldKey]: fieldValue }
    }
  });
  assert.equal(createdAnimal.response.status, 201, JSON.stringify(createdAnimal.payload));
  const animalId = createdAnimal.payload.id;
  assert.ok(animalId);

  const searchQuery = new URLSearchParams({
    species: speciesId,
    [`attr.${fieldKey}`]: fieldValue,
    page: "1"
  });
  const filtered = await apiRequest(`/api/v1/core/animals?${searchQuery}`, {
    token: publicUser.token
  });
  assert.equal(filtered.response.status, 200, JSON.stringify(filtered.payload));
  assert.ok(
    filtered.payload.animals.some((animal) => animal.id === animalId),
    "PUBLIC search should find the animal by its new custom field"
  );

  const medicalPath = `/api/v1/medical/animals/${animalId}/records`;
  for (const token of [publicUser.token, shelter.token]) {
    const denied = await apiRequest(medicalPath, { token });
    assert.equal(denied.response.status, 403);
    assert.equal(denied.payload?.code, "FORBIDDEN");
    assert.equal("records" in (denied.payload ?? {}), false);
    assert.equal("latestClearance" in (denied.payload ?? {}), false);
  }

  const clearance = await apiRequest(medicalPath, {
    method: "POST",
    token: medical.token,
    body: {
      type: "NOTE",
      details: `Integration clearance ${suffix}`,
      recordDate: todayUtc(),
      clearance: { cleared: true, validUntil: dateUtcDaysFromNow(365) }
    }
  });
  assert.equal(clearance.response.status, 201, JSON.stringify(clearance.payload));
  assert.equal(clearance.payload?.clearance?.cleared, true);

  const afterClearance = await apiRequest(`/api/v1/core/animals?${searchQuery}`, {
    token: publicUser.token
  });
  assert.equal(afterClearance.response.status, 200);
  assert.equal(
    afterClearance.payload.animals.find((animal) => animal.id === animalId)?.is_cleared,
    true,
    "medical clearance should synchronize to adoption-core"
  );

  const idempotencyKey = randomUUID();
  const sosBody = {
    lat: 30.0444,
    lng: 31.2357,
    description: `Integration SOS ${suffix}`
  };
  const sosHeaders = { "Idempotency-Key": idempotencyKey };
  const firstSos = await apiRequest("/api/v1/rescue/sos", {
    method: "POST",
    headers: sosHeaders,
    body: sosBody
  });
  assert.equal(firstSos.response.status, 201, JSON.stringify(firstSos.payload));

  const replay = await apiRequest("/api/v1/rescue/sos", {
    method: "POST",
    headers: sosHeaders,
    body: sosBody
  });
  assert.equal(replay.response.status, 201, JSON.stringify(replay.payload));
  assert.equal(replay.payload.reportId, firstSos.payload.reportId);

  const conflict = await apiRequest("/api/v1/rescue/sos", {
    method: "POST",
    headers: sosHeaders,
    body: { ...sosBody, description: `${sosBody.description} changed` }
  });
  assert.equal(conflict.response.status, 409);
  assert.equal(conflict.payload?.code, "CONFLICT");
});
