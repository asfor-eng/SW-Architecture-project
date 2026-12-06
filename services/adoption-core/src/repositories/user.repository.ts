import { Pool } from "pg";
import { UserRecord } from "../types";

export class UserRepository {
  constructor(private readonly pool: Pool) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.pool.query<UserRecord>(
      `SELECT id, email, password_hash, role, verified
       FROM core.users WHERE email = $1`,
      [email]
    );
    return result.rows[0] ?? null;
  }

  async create(email: string, passwordHash: string): Promise<UserRecord> {
    const result = await this.pool.query<UserRecord>(
      `INSERT INTO core.users (id, email, password_hash, role)
       VALUES (gen_random_uuid(), $1, $2, 'PUBLIC')
       RETURNING id, email, password_hash, role, verified`,
      [email, passwordHash]
    );
    return result.rows[0];
  }
}
