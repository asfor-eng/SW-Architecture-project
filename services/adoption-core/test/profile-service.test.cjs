const test = require("node:test");
const assert = require("node:assert/strict");
const { ProfileService } = require("../dist/services/profile.service");

const shelterId = "20000000-0000-4000-8000-000000000001";
const speciesId = "30000000-0000-4000-8000-000000000001";

test("profile service validates custom fields and invalidates search cache", async () => {
  const invalidations = [];
  const definitions = [{
    id: "field-1",
    species_id: speciesId,
    key: "coat_color",
    label: "Coat color",
    type: "enum",
    required: true,
    options: ["black", "white"],
    filterable: true,
    active: true,
    version: 1
  }];
  const animals = {
    async create(animal) {
      return { id: "animal-1", ...animal, is_cleared: false };
    }
  };
  const schemas = {
    async getDefinitions() {
      return definitions;
    }
  };
  const cache = {
    async invalidateByPrefix(prefix) {
      invalidations.push(prefix);
    }
  };
  const profiles = new ProfileService(animals, schemas, cache);

  await assert.rejects(
    profiles.createAnimal({ shelterId, speciesId, name: "Milo", attributes: {} }),
    /Required attribute is missing: coat_color/
  );
  await assert.rejects(
    profiles.createAnimal({
      shelterId,
      speciesId,
      name: "Milo",
      attributes: { coat_color: "blue" }
    }),
    /invalid value/
  );
  const animal = await profiles.createAnimal({
    shelterId,
    speciesId,
    name: "Milo",
    attributes: { coat_color: "black" }
  });
  assert.equal(animal.name, "Milo");
  assert.deepEqual(invalidations, ["animal-search:"]);
});
