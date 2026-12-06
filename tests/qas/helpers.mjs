import { Pool } from "pg";

export const baseUrl = (
  process.env.GATEWAY_URL ?? "http://localhost:8080"
).replace(/\/+$/, "");
export const demoPassword = process.env.DEMO_PASSWORD ?? "DemoPassword123!";
export const demoUsers = {
  PUBLIC: process.env.DEMO_PUBLIC_EMAIL ?? "public@example.test",
  SHELTER: process.env.DEMO_SHELTER_EMAIL ?? "shelter@example.test",
  MEDICAL: process.env.DEMO_MEDICAL_EMAIL ?? "medical@example.test",
  ADMIN: process.env.DEMO_ADMIN_EMAIL ?? "admin@example.test"
};
export const demoShelterId =
  process.env.DEMO_SHELTER_ID ?? "20000000-0000-4000-8000-000000000001";

export async function apiRequest(path, { token, method = "GET", headers = {}, body } = {}) {
  const requestHeaders = new Headers(headers);
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) requestHeaders.set("Content-Type", "application/json");
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(Number(process.env.HTTP_TIMEOUT_MS ?? 10000))
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return { response, payload };
}

export async function login(role) {
  const { response, payload } = await apiRequest("/api/v1/core/auth/login", {
    method: "POST",
    body: { email: demoUsers[role], password: demoPassword }
  });
  if (!response.ok || typeof payload?.token !== "string") {
    throw new Error(`Demo ${role} login failed (${response.status}): ${payload?.message ?? "invalid response"}`);
  }
  return payload;
}

export function poolFor(databaseUrl, fallback) {
  return new Pool({
    connectionString: databaseUrl ?? fallback,
    max: Number(process.env.QAS_DB_POOL_SIZE ?? 4),
    connectionTimeoutMillis: 5000
  });
}

export function dogSpeciesId() {
  return process.env.DOG_SPECIES_ID ?? "30000000-0000-4000-8000-000000000001";
}

export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function dateUtcDaysFromNow(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
