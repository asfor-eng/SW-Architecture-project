export type UserRole = "PUBLIC" | "SHELTER" | "MEDICAL" | "ADMIN";
export type FieldType = "text" | "number" | "bool" | "enum" | "date";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  email: string;
  role: UserRole;
  verified: boolean;
}

export interface Species {
  id: string;
  name: string;
  created_at: string;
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

export interface Animal {
  id: string;
  shelter_id: string;
  species_id: string;
  species_name?: string;
  name: string;
  status: "AVAILABLE" | "PENDING" | "ADOPTED";
  is_cleared: boolean;
  attributes: Record<string, unknown>;
  photos?: Array<{ id?: string; thumb_key?: string | null; thumbKey?: string | null }>;
  thumb_key?: string | null;
  photo_id?: string;
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  animals: Animal[];
  page: number;
  pageSize: number;
  total: number;
}

export interface MedicalRecord {
  id: string;
  animal_id: string;
  vet_id: string;
  type: "VACCINATION" | "TREATMENT" | "SURGERY" | "NOTE";
  details: string;
  record_date: string;
  created_at: string;
}

export interface HealthClearance {
  cleared: boolean;
  valid_until: string;
  issued_at: string;
}

export interface MedicalRecordsResponse {
  records: MedicalRecord[];
  latestClearance: HealthClearance | null;
}

export interface LostFoundReport {
  id: string;
  kind: "LOST" | "FOUND";
  owner_id: string;
  species_id: string;
  description: string;
  lat: number;
  lng: number;
  photo_key: string | null;
  status: "ACTIVE" | "RESOLVED";
  created_at: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getToken(): string | null {
  return localStorage.getItem("pet-portal-token");
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    headers
  });
  if (!response.ok) {
    let payload: { code?: string; message?: string } = {};
    try {
      payload = (await response.json()) as typeof payload;
    } catch {
      payload = {};
    }
    throw new ApiError(
      response.status,
      payload.code ?? "UNAVAILABLE",
      payload.message ?? `Request failed (${response.status})`
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function asErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) return error.message;
  return "An unexpected error occurred";
}

export function thumbnailUrl(animal: Animal): string | null {
  const photo = animal.photos?.find((item) => item.thumb_key ?? item.thumbKey);
  const key = photo?.thumb_key ?? photo?.thumbKey ?? animal.thumb_key;
  const photoId = photo?.id ?? animal.photo_id;
  if (key?.startsWith("thumbs/")) {
    const filename = key.slice("thumbs/".length);
    return `/media/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
  if (photoId && /^[0-9a-f-]+$/i.test(photoId)) {
    return `/media/thumbs/${encodeURIComponent(photoId)}.webp`;
  }
  return null;
}
