import { Pool } from "pg";
import { SosPayloadMatch, SosRecord, SosStatus } from "../types";

interface SosRow {
  id: string;
  idempotency_key: string;
  reporter_id: string | null;
  lat: number;
  lng: number;
  description: string;
  photo_key: string | null;
  status: SosStatus;
  accepted_by: string | null;
  created_at: Date;
}

function mapSos(row: SosRow): SosRecord {
  return {
    reportId: row.id,
    idempotencyKey: row.idempotency_key,
    reporterId: row.reporter_id,
    lat: Number(row.lat),
    lng: Number(row.lng),
    description: row.description,
    photoKey: row.photo_key,
    status: row.status,
    acceptedBy: row.accepted_by,
    createdAt: row.created_at
  };
}

const sosColumns = `id, idempotency_key, reporter_id,
  ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
  description, photo_key, status, accepted_by, created_at`;

export class SosRepository {
  constructor(private readonly pool: Pool) {}

  async findByIdempotencyKey(key: string): Promise<SosRecord | null> {
    const result = await this.pool.query<SosRow>(
      `SELECT ${sosColumns}
       FROM rescue.sos_reports WHERE idempotency_key = $1`,
      [key]
    );
    return result.rows[0] ? mapSos(result.rows[0]) : null;
  }

  async create(
    dto: {
      lat: number;
      lng: number;
      description: string;
      photoKey: string | null;
    },
    idempotencyKey: string,
    reporterId: string | null
  ): Promise<SosRecord> {
    const result = await this.pool.query<SosRow>(
      `INSERT INTO rescue.sos_reports
        (id, reporter_id, idempotency_key, location, description, photo_key)
       VALUES (
        gen_random_uuid(), $1, $2,
        ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, $6
       )
       RETURNING ${sosColumns}`,
      [reporterId, idempotencyKey, dto.lng, dto.lat, dto.description, dto.photoKey]
    );
    return mapSos(result.rows[0]);
  }

  async accept(reportId: string, shelterUserId: string): Promise<SosRecord | null> {
    const result = await this.pool.query<SosRow>(
      `UPDATE rescue.sos_reports
       SET status = 'ACCEPTED', accepted_by = $2
       WHERE id = $1 AND status = 'OPEN'
       RETURNING ${sosColumns}`,
      [reportId, shelterUserId]
    );
    return result.rows[0] ? mapSos(result.rows[0]) : null;
  }

  async findById(reportId: string): Promise<SosRecord | null> {
    const result = await this.pool.query<SosRow>(
      `SELECT ${sosColumns} FROM rescue.sos_reports WHERE id = $1`,
      [reportId]
    );
    return result.rows[0] ? mapSos(result.rows[0]) : null;
  }

  async listActiveNearby(
    lat: number,
    lng: number,
    radiusKm: number
  ): Promise<SosRecord[]> {
    const result = await this.pool.query<SosRow>(
      `SELECT ${sosColumns}
       FROM rescue.sos_reports
       WHERE status = 'OPEN'
         AND ST_DWithin(
           location,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           $3
         )
       ORDER BY created_at DESC`,
      [lng, lat, radiusKm * 1000]
    );
    return result.rows.map(mapSos);
  }

  matchesPayload(report: SosRecord, payload: SosPayloadMatch): boolean {
    return (
      report.lat === payload.lat &&
      report.lng === payload.lng &&
      report.description === payload.description &&
      report.photoKey === payload.photoKey
    );
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }
}
