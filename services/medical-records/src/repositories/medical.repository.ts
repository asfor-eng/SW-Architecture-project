import { Pool } from "pg";
import {
  HealthClearance,
  MedicalRecord,
  NewMedicalRecord
} from "../types";

export class MedicalRepository {
  constructor(private readonly pool: Pool) {}

  async listRecords(animalId: string): Promise<MedicalRecord[]> {
    const result = await this.pool.query<MedicalRecord>(
      `SELECT id, animal_id, vet_id, type, details, record_date, created_at
       FROM medical.medical_records
       WHERE animal_id = $1
       ORDER BY record_date DESC, created_at DESC, id`,
      [animalId]
    );
    return result.rows;
  }

  async latestClearance(animalId: string): Promise<HealthClearance | null> {
    const result = await this.pool.query<HealthClearance>(
      `SELECT id, animal_id, vet_id, cleared, issued_at, valid_until
       FROM medical.health_clearances
       WHERE animal_id = $1
       ORDER BY issued_at DESC, id DESC
       LIMIT 1`,
      [animalId]
    );
    return result.rows[0] ?? null;
  }

  async addRecord(
    record: NewMedicalRecord,
    clearance: { cleared: boolean; validUntil: string } | null
  ): Promise<{ record: MedicalRecord; clearance: HealthClearance | null }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const recordResult = await client.query<MedicalRecord>(
        `INSERT INTO medical.medical_records
          (id, animal_id, vet_id, type, details, record_date)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)
         RETURNING id, animal_id, vet_id, type, details, record_date, created_at`,
        [
          record.animalId,
          record.vetId,
          record.type,
          record.details,
          record.recordDate
        ]
      );
      let clearanceResult: HealthClearance | null = null;
      if (clearance) {
        const inserted = await client.query<HealthClearance>(
          `INSERT INTO medical.health_clearances
            (id, animal_id, vet_id, cleared, valid_until)
           VALUES (gen_random_uuid(), $1, $2, $3, $4)
           RETURNING id, animal_id, vet_id, cleared, issued_at, valid_until`,
          [
            record.animalId,
            record.vetId,
            clearance.cleared,
            clearance.validUntil
          ]
        );
        clearanceResult = inserted.rows[0];
      }
      await client.query("COMMIT");
      return { record: recordResult.rows[0], clearance: clearanceResult };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("medical-records transaction rollback failed", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
