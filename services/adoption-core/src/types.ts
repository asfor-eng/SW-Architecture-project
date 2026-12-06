export type UserRole = "PUBLIC" | "SHELTER" | "MEDICAL" | "ADMIN";
export type FieldType = "text" | "number" | "bool" | "enum" | "date";
export type AnimalStatus = "AVAILABLE" | "PENDING" | "ADOPTED";
export type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  verified: boolean;
}

export interface SafeUser {
  id: string;
  email: string;
  role: UserRole;
  verified: boolean;
}

export interface SpeciesRecord {
  id: string;
  name: string;
  created_at: Date;
}

export interface FieldDefinition {
  id: string;
  species_id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options: unknown;
  filterable: boolean;
  active: boolean;
  version: number;
}

export interface AnimalRecord {
  id: string;
  shelter_id: string;
  species_id: string;
  name: string;
  status: AnimalStatus;
  is_cleared: boolean;
  attributes: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface ApplicationRecord {
  id: string;
  animal_id: string;
  user_id: string;
  answers: Record<string, unknown>;
  status: ApplicationStatus;
  decided_by: string | null;
  updated_at: Date;
}

export interface AnimalSearchFilters {
  species?: string;
  isCleared?: boolean;
  attributes: Record<string, unknown>;
  page: number;
}

export interface AnimalSearchResult {
  animals: AnimalRecord[];
  page: number;
  pageSize: 20;
  total: number;
}
