import { Pool } from "pg";
import { FieldDefinition, FieldType, SpeciesRecord } from "../types";

export interface NewFieldDefinition {
  speciesId: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options: unknown;
  filterable: boolean;
}

export class SchemaRepository {
  constructor(private readonly pool: Pool) {}

  async listSpecies(): Promise<SpeciesRecord[]> {
    const result = await this.pool.query<SpeciesRecord>(
      `SELECT id, name, created_at FROM core.species ORDER BY name`
    );
    return result.rows;
  }

  async speciesExists(speciesId: string): Promise<boolean> {
    const result = await this.pool.query<{ found: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM core.species WHERE id = $1) AS found`,
      [speciesId]
    );
    return result.rows[0].found;
  }

  async getDefinitions(
    speciesId: string,
    activeOnly: boolean
  ): Promise<FieldDefinition[]> {
    const result = await this.pool.query<FieldDefinition>(
      `SELECT id, species_id, key, label, type, required, options, filterable, active, version
       FROM core.field_definitions
       WHERE species_id = $1 ${activeOnly ? "AND active = true" : ""}
       ORDER BY key`,
      [speciesId]
    );
    return result.rows;
  }

  async getFilterableKeys(species?: string): Promise<string[]> {
    const params: string[] = [];
    let speciesClause = "";
    if (species) {
      params.push(species);
      speciesClause = `AND (s.id::text = $1 OR s.name = $1)`;
    }
    const result = await this.pool.query<{ key: string }>(
      `SELECT DISTINCT fd.key
       FROM core.field_definitions fd
       JOIN core.species s ON s.id = fd.species_id
       WHERE fd.active = true AND fd.filterable = true ${speciesClause}`,
      params
    );
    return result.rows.map((row) => row.key);
  }

  async addCustomField(field: NewFieldDefinition): Promise<FieldDefinition> {
    const result = await this.pool.query<FieldDefinition>(
      `INSERT INTO core.field_definitions
        (id, species_id, key, label, type, required, options, filterable, active, version)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6::jsonb, $7, true, 1)
       RETURNING id, species_id, key, label, type, required, options, filterable, active, version`,
      [
        field.speciesId,
        field.key,
        field.label,
        field.type,
        field.required,
        field.options === null ? null : JSON.stringify(field.options),
        field.filterable
      ]
    );
    return result.rows[0];
  }
}
