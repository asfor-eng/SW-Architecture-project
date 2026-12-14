import { Pool } from "pg";
import { ApplicationRecord, ApplicationStatus } from "../types";

export class ApplicationRepository {
  constructor(private readonly pool: Pool) {}

  async submit(
    id: string,
    animalId: string,
    userId: string,
    answers: Record<string, unknown>
  ): Promise<ApplicationRecord> {
    const result = await this.pool.query<ApplicationRecord>(
      `WITH reserved AS (
         UPDATE core.animals SET status = 'PENDING', updated_at = now()
         WHERE id = $2 AND status = 'AVAILABLE'
       )
       INSERT INTO core.applications (id, animal_id, user_id, answers, status)
       VALUES ($1, $2, $3, $4::jsonb, 'PENDING')
       RETURNING id, animal_id, user_id, answers, status, decided_by, updated_at`,
      [id, animalId, userId, JSON.stringify(answers)]
    );
    return result.rows[0];
  }

  async updateStatus(
    id: string,
    status: Exclude<ApplicationStatus, "PENDING">,
    decidedBy: string
  ): Promise<ApplicationRecord | null> {
    const result = await this.pool.query<ApplicationRecord>(
      `UPDATE core.applications
       SET status = $2, decided_by = $3, updated_at = now()
       WHERE id = $1 AND status = 'PENDING'
       RETURNING id, animal_id, user_id, answers, status, decided_by, updated_at`,
      [id, status, decidedBy]
    );
    return result.rows[0] ?? null;
  }

  async exists(id: string): Promise<boolean> {
    const result = await this.pool.query<{ found: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM core.applications WHERE id = $1) AS found`,
      [id]
    );
    return result.rows[0].found;
  }
}
