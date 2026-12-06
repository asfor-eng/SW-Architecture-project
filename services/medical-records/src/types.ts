export type UserRole = "PUBLIC" | "SHELTER" | "MEDICAL" | "ADMIN";
export type RecordType = "VACCINATION" | "TREATMENT" | "SURGERY" | "NOTE";
export type AuditOutcome = "ALLOWED" | "DENIED";

export interface Actor {
  userId: string | undefined;
  role: string | undefined;
  ip: string | undefined;
  endpoint: string;
}

export interface AuditAttempt {
  userId: string | null;
  role: string;
  ip: string | null;
  endpoint: string;
  outcome: AuditOutcome;
}

export interface MedicalRecord {
  id: string;
  animal_id: string;
  vet_id: string;
  type: RecordType;
  details: string;
  record_date: string;
  created_at: Date;
}

export interface HealthClearance {
  id: string;
  animal_id: string;
  vet_id: string;
  cleared: boolean;
  issued_at: Date;
  valid_until: string;
}

export interface ClearanceDto {
  cleared: boolean;
  validUntil: string;
}

export interface NewMedicalRecord {
  animalId: string;
  vetId: string;
  type: RecordType;
  details: string;
  recordDate: string;
}
