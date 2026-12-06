import { Pool } from "pg";
import { LostFoundDto, LostFoundRecord } from "../types";

interface LostFoundRow extends Omit<LostFoundRecord, "lat" | "lng"> {
  lat: number;
  lng: number;
}

const columns = `id, kind, owner_id, species_id, description,
  ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
  photo_key, status, created_at`;

function mapReport(row: LostFoundRow): LostFoundRecord {
  return { ...row, lat: Number(row.lat), lng: Number(row.lng) };
}

export class LostFoundRepository {
  constructor(private readonly pool: Pool) {}

  async create(dto: LostFoundDto, ownerId: string): Promise<LostFoundRecord> {
    const result = await this.pool.query<LostFoundRow>(
      `INSERT INTO rescue.lost_found
        (id, kind, owner_id, species_id, description, location, photo_key)
       VALUES (
        gen_random_uuid(), $1, $2, $3, $4,
        ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography,
        $7
       )
       RETURNING ${columns}`,
      [
        dto.kind,
        ownerId,
        dto.speciesId,
        dto.description,
        dto.coordinates.lng,
        dto.coordinates.lat,
        dto.photoKey
      ]
    );
    return mapReport(result.rows[0]);
  }

  async searchNearby(
    lat: number,
    lng: number,
    radiusKm: number
  ): Promise<LostFoundRecord[]> {
    const result = await this.pool.query<LostFoundRow>(
      `SELECT ${columns}
       FROM rescue.lost_found
       WHERE status = 'ACTIVE'
         AND ST_DWithin(
           location,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           $3
         )
       ORDER BY created_at DESC`,
      [lng, lat, radiusKm * 1000]
    );
    return result.rows.map(mapReport);
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
