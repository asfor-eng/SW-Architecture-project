import { Pool } from "pg";
import { AuditAttempt } from "../types";

export class AuditRepository {
  constructor(private readonly pool: Pool) {}

  async append(attempt: AuditAttempt): Promise<void> {
    await this.pool.query(
      `INSERT INTO medical.audit_log (user_id, role, ip, endpoint, outcome)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        attempt.userId,
        attempt.role,
        attempt.ip,
        attempt.endpoint,
        attempt.outcome
      ]
    );
  }
}
