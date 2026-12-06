import { createHash } from "node:crypto";
import { poolFor } from "./helpers.mjs";

const total = 10000;
const seedNamePrefix = "QAS6 Seed";
const dogBreeds = [
  "Golden Retriever",
  "Labrador Retriever",
  "German Shepherd",
  "Beagle",
  "Border Collie",
  "Mixed"
];
const names = [
  "Milo", "Luna", "Coco", "Daisy", "Max", "Bella", "Charlie", "Willow",
  "Rocky", "Poppy", "Teddy", "Ruby", "Archie", "Rosie", "Finn", "Olive"
];

function seedUuid(number) {
  const bytes = createHash("sha256")
    .update(`milestone3-qas6:${number}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function attributesFor(number, isBird) {
  if (isBird) {
    return {
      can_fly: number % 4 !== 0,
      vocalization: ["quiet", "moderate", "loud"][number % 3]
    };
  }
  return {
    breed: dogBreeds[number % dogBreeds.length],
    good_with_children: number % 3 !== 0
  };
}

const isClean = process.argv.includes("--clean");
const coreUrl =
  process.env.CORE_DATABASE_URL ??
  process.env.DATABASE_URL ??
  "postgres://core_user:core_dev_password@localhost:5432/pet_portal";
const pool = poolFor(coreUrl, coreUrl);
const ids = Array.from({ length: total }, (_, index) => seedUuid(index + 1));

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const role = await client.query("SELECT current_user");
    if (role.rows[0]?.current_user !== "core_user") {
      throw new Error("QAS seed must connect as core_user");
    }

    if (isClean) {
      const deleted = await client.query(
        `DELETE FROM core.animals
         WHERE id = ANY($1::uuid[])
           AND name LIKE $2`,
        [ids, `${seedNamePrefix} %`]
      );
      await client.query("COMMIT");
      console.log(`Removed ${deleted.rowCount} QAS seed animals.`);
    } else {
      const species = await client.query(
        "SELECT id, name FROM core.species WHERE name IN ('Dog', 'Bird')"
      );
      const byName = new Map(species.rows.map((row) => [row.name, row.id]));
      const shelter = await client.query(
        "SELECT id FROM core.shelters ORDER BY id LIMIT 1"
      );
      if (!byName.has("Dog") || !byName.has("Bird") || !shelter.rows[0]) {
        throw new Error("Seed Dog, Bird, and a shelter before generating QAS animals");
      }

      const speciesIds = [];
      const animalNames = [];
      const statuses = [];
      const attributes = [];
      for (let index = 1; index <= total; index += 1) {
        const isBird = index % 5 === 0;
        speciesIds.push(isBird ? byName.get("Bird") : byName.get("Dog"));
        animalNames.push(
          `${seedNamePrefix} ${names[index % names.length]}-${String(index).padStart(5, "0")}`
        );
        statuses.push("AVAILABLE");
        attributes.push(JSON.stringify(attributesFor(index, isBird)));
      }

      const inserted = await client.query(
        `INSERT INTO core.animals AS target
          (id, shelter_id, species_id, name, status, attributes)
         SELECT seed.id, $6, seed.species_id, seed.name, seed.status,
                seed.attributes_json::jsonb
         FROM unnest(
           $1::uuid[], $2::uuid[], $3::text[], $4::text[], $5::text[]
         ) AS seed(id, species_id, name, status, attributes_json)
         ON CONFLICT (id) DO UPDATE
           SET shelter_id = EXCLUDED.shelter_id,
               species_id = EXCLUDED.species_id,
               name = EXCLUDED.name,
               status = EXCLUDED.status,
               attributes = EXCLUDED.attributes,
               updated_at = now()
           WHERE target.name LIKE $7
         RETURNING id`,
        [
          ids,
          speciesIds,
          animalNames,
          statuses,
          attributes,
          shelter.rows[0].id,
          `${seedNamePrefix} %`
        ]
      );
      if (inserted.rowCount !== total) {
        throw new Error(
          `Expected to seed ${total} animals, but only ${inserted.rowCount} rows were inserted or updated. Check for ID collisions.`
        );
      }
      await client.query("COMMIT");
      console.log(`Seeded ${inserted.rowCount} deterministic QAS animals (20% Bird, 80% Dog).`);
      console.log("Run `npm run qas:seed:clean` to remove only these tagged rows.");
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
