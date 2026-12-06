import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  apiRequest,
  demoShelterId,
  dogSpeciesId,
  login
} from "./helpers.mjs";

const startedAt = performance.now();
const shelter = await login("SHELTER");
const publicUser = await login("PUBLIC");
const speciesId = dogSpeciesId();
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const fieldKey = `qas1_${suffix}`;

const legacyAnimal = await apiRequest("/api/v1/core/animals", {
  method: "POST",
  token: shelter.token,
  body: {
    shelterId: demoShelterId,
    speciesId,
    name: `QAS-1 legacy ${suffix}`,
    attributes: { breed: "QAS legacy" }
  }
});
assert.equal(legacyAnimal.response.status, 201, JSON.stringify(legacyAnimal.payload));

const addedField = await apiRequest(`/api/v1/core/species/${speciesId}/fields`, {
  method: "POST",
  token: shelter.token,
  body: {
    key: fieldKey,
    label: `QAS-1 custom ${suffix}`,
    type: "text",
    required: false,
    filterable: true
  }
});
assert.equal(addedField.response.status, 201, JSON.stringify(addedField.payload));

const schema = await apiRequest(`/api/v1/core/species/${speciesId}/schema`);
assert.equal(schema.response.status, 200);
assert.ok(schema.payload.some((field) => field.key === fieldKey));

const newAnimal = await apiRequest("/api/v1/core/animals", {
  method: "POST",
  token: shelter.token,
  body: {
    shelterId: demoShelterId,
    speciesId,
    name: `QAS-1 dynamic ${suffix}`,
    attributes: { breed: "QAS dynamic", [fieldKey]: suffix }
  }
});
assert.equal(newAnimal.response.status, 201, JSON.stringify(newAnimal.payload));

const filter = new URLSearchParams({
  species: speciesId,
  [`attr.${fieldKey}`]: suffix,
  page: "1"
});
const search = await apiRequest(`/api/v1/core/animals?${filter}`, {
  token: publicUser.token
});
assert.equal(search.response.status, 200, JSON.stringify(search.payload));
assert.ok(search.payload.animals.some((animal) => animal.id === newAnimal.payload.id));

const legacyFilter = new URLSearchParams({
  species: speciesId,
  "attr.breed": "QAS legacy",
  page: "1"
});
const legacySearch = await apiRequest(`/api/v1/core/animals?${legacyFilter}`, {
  token: publicUser.token
});
assert.equal(legacySearch.response.status, 200, JSON.stringify(legacySearch.payload));
assert.ok(
  legacySearch.payload.animals.some((animal) => animal.id === legacyAnimal.payload.id),
  "Existing profiles should remain searchable after the schema change"
);

const elapsedMs = performance.now() - startedAt;
assert.ok(elapsedMs < 5 * 60 * 1000, `Dynamic field flow took ${elapsedMs} ms`);
console.log(`QAS-1 passed in ${elapsedMs.toFixed(1)} ms; legacy and new profiles both loaded.`);
