import { Pool } from "pg";

export class CoreRepository {
  constructor(private readonly pool: Pool) {}

  async setThumbnailKey(
    photoId: string,
    animalId: string,
    thumbnailKey: string
  ): Promise<void> {
    const result = await this.pool.query(
      `UPDATE core.animal_photos
       SET thumb_key = $3
       WHERE id = $1 AND animal_id = $2`,
      [photoId, animalId, thumbnailKey]
    );
    if (result.rowCount !== 1) {
      throw new Error(`Photo ${photoId} was not found for animal ${animalId}`);
    }
  }

  async getUserEmail(userId: string): Promise<string | null> {
    const result = await this.pool.query<{ email: string }>(
      `SELECT email FROM core.users WHERE id = $1`,
      [userId]
    );
    return result.rows[0]?.email ?? null;
  }

  async getShelterEmails(): Promise<string[]> {
    const result = await this.pool.query<{ email: string }>(
      `SELECT DISTINCT u.email
       FROM core.shelters s
       JOIN core.users u ON u.id = s.admin_user_id
       WHERE u.role = 'SHELTER'`
    );
    return result.rows.map((row) => row.email);
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
