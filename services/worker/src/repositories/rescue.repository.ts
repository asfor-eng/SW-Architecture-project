import { Pool } from "pg";

export interface LostFoundMatch {
  id: string;
  owner_id: string;
  description: string;
  lat: number;
  lng: number;
}

interface LostFoundMatchRow extends Omit<LostFoundMatch, "lat" | "lng"> {
  lat: number | string;
  lng: number | string;
}

export class RescueRepository {
  constructor(private readonly pool: Pool) {}

  async findActiveLostReportsWithinFiveKm(
    lat: number,
    lng: number
  ): Promise<LostFoundMatch[]> {
    const result = await this.pool.query<LostFoundMatchRow>(
      `SELECT id, owner_id, description,
              ST_Y(location::geometry) AS lat,
              ST_X(location::geometry) AS lng
       FROM rescue.lost_found
       WHERE kind = 'LOST'
         AND status = 'ACTIVE'
         AND ST_DWithin(
           location,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           5000
         )
       ORDER BY created_at DESC`,
      [lng, lat]
    );
    return result.rows.map((row) => ({
      ...row,
      lat: Number(row.lat),
      lng: Number(row.lng)
    }));
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
