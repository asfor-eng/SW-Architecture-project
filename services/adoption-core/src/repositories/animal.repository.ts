import { Pool } from "pg";
import {
  AnimalRecord,
  AnimalSearchFilters,
  AnimalSearchResult,
  AnimalStatus
} from "../types";

export interface NewAnimal {
  id: string;
  shelterId: string;
  speciesId: string;
  name: string;
  status: AnimalStatus;
  attributes: Record<string, unknown>;
}

export interface UpdatedAnimal {
  name: string;
  status: AnimalStatus;
  attributes: Record<string, unknown>;
}

export interface PhotoRecord {
  id: string;
  animal_id: string;
  original_key: string;
  thumb_key: string | null;
  sort_order: number;
}

export class AnimalRepository {
  constructor(private readonly pool: Pool) {}

  async create(animal: NewAnimal): Promise<AnimalRecord> {
    const result = await this.pool.query<AnimalRecord>(
      `INSERT INTO core.animals
        (id, shelter_id, species_id, name, status, attributes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, shelter_id, species_id, name, status, is_cleared, attributes, created_at, updated_at`,
      [
        animal.id,
        animal.shelterId,
        animal.speciesId,
        animal.name,
        animal.status,
        JSON.stringify(animal.attributes)
      ]
    );
    return result.rows[0];
  }

  async findById(id: string): Promise<AnimalRecord | null> {
    const result = await this.pool.query<AnimalRecord>(
      `SELECT id, shelter_id, species_id, name, status, is_cleared, attributes, created_at, updated_at
       FROM core.animals WHERE id = $1`,
      [id]
    );
    return result.rows[0] ?? null;
  }

  async update(id: string, animal: UpdatedAnimal): Promise<AnimalRecord> {
    const result = await this.pool.query<AnimalRecord>(
      `UPDATE core.animals
       SET name = $2, status = $3, attributes = $4::jsonb, updated_at = now()
       WHERE id = $1
       RETURNING id, shelter_id, species_id, name, status, is_cleared, attributes, created_at, updated_at`,
      [id, animal.name, animal.status, JSON.stringify(animal.attributes)]
    );
    return result.rows[0];
  }

  async updateClearance(id: string, isCleared: boolean): Promise<AnimalRecord | null> {
    const result = await this.pool.query<AnimalRecord>(
      `UPDATE core.animals SET is_cleared = $2, updated_at = now()
       WHERE id = $1
       RETURNING id, shelter_id, species_id, name, status, is_cleared, attributes, created_at, updated_at`,
      [id, isCleared]
    );
    return result.rows[0] ?? null;
  }

  async search(filters: AnimalSearchFilters): Promise<AnimalSearchResult> {
    const where: string[] = [`a.status IN ('AVAILABLE', 'PENDING')`];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (filters.species) {
      const parameter = addParam(filters.species);
      where.push(`(s.id::text = ${parameter} OR s.name = ${parameter})`);
    }
    if (filters.isCleared !== undefined) {
      where.push(`a.is_cleared = ${addParam(filters.isCleared)}`);
    }
    if (Object.keys(filters.attributes).length > 0) {
      where.push(`a.attributes @> ${addParam(JSON.stringify(filters.attributes))}::jsonb`);
    }

    const whereSql = where.join(" AND ");
    const countResult = await this.pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM core.animals a
       JOIN core.species s ON s.id = a.species_id
       WHERE ${whereSql}`,
      params
    );
    const limitParam = `$${params.length + 1}`;
    const offsetParam = `$${params.length + 2}`;
    const result = await this.pool.query<AnimalRecord & { species_name: string }>(
      `SELECT a.id, a.shelter_id, a.species_id, s.name AS species_name,
              a.name, a.status, a.is_cleared, a.attributes, a.created_at, a.updated_at
       FROM core.animals a
       JOIN core.species s ON s.id = a.species_id
       WHERE ${whereSql}
       ORDER BY a.created_at DESC, a.id
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      [...params, 20, (filters.page - 1) * 20]
    );
    return {
      animals: result.rows,
      page: filters.page,
      pageSize: 20,
      total: Number(countResult.rows[0].count)
    };
  }

  async createPhoto(animalId: string, originalKey: string): Promise<PhotoRecord> {
    const result = await this.pool.query<PhotoRecord>(
      `INSERT INTO core.animal_photos (id, animal_id, original_key, sort_order)
       VALUES (gen_random_uuid(), $1, $2, 0)
       RETURNING id, animal_id, original_key, thumb_key, sort_order`,
      [animalId, originalKey]
    );
    return result.rows[0];
  }
}
