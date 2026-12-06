export type SosStatus = "OPEN" | "ACCEPTED" | "CLOSED";
export type LostFoundKind = "LOST" | "FOUND";
export type LostFoundStatus = "ACTIVE" | "RESOLVED";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface SosDto extends Coordinates {
  description: string;
  photoKey: string | null;
}

export interface SosRecord {
  reportId: string;
  idempotencyKey: string;
  reporterId: string | null;
  lat: number;
  lng: number;
  description: string;
  photoKey: string | null;
  status: SosStatus;
  acceptedBy: string | null;
  createdAt: Date;
}

export interface SosPayloadMatch {
  lat: number;
  lng: number;
  description: string;
  photoKey: string | null;
}

export interface LostFoundDto {
  kind: LostFoundKind;
  speciesId: string;
  description: string;
  photoKey: string | null;
  coordinates: Coordinates;
}

export interface LostFoundRecord {
  id: string;
  kind: LostFoundKind;
  owner_id: string;
  species_id: string;
  description: string;
  lat: number;
  lng: number;
  photo_key: string | null;
  status: LostFoundStatus;
  created_at: Date;
}
