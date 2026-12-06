import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { apiRequest, poolFor } from "./helpers.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const autoStop = process.argv.includes("--stop-replica");
const intervalMs = Number(process.env.SOS_INTERVAL_MS ?? 1000);
const deadlineMs = Number(process.env.FAILOVER_TIMEOUT_MS ?? 60000);
const baseUrl = (
  process.env.GATEWAY_URL ?? "http://localhost:8080"
).replace(/\/+$/, "");
const rescuePool = poolFor(
  process.env.RESCUE_DATABASE_URL,
  "postgres://rescue_user:rescue_dev_password@localhost:5432/pet_portal"
);
const acknowledged = [];
let replicaStopped = false;

function compose(args) {
  execFileSync(process.env.DOCKER_COMMAND ?? "docker", ["compose", ...args], {
    cwd: root,
    stdio: "inherit"
  });
}

function newPayload(sequence) {
  return {
    key: `qas5-${process.pid}-${Date.now()}-${sequence}`,
    body: {
      lat: 30.0444,
      lng: 31.2357,
      description: `QAS-5 failover probe ${sequence}`
    }
  };
}

async function sendSos(sequence) {
  const { key, body } = newPayload(sequence);
  const { response, payload } = await apiRequest("/api/v1/rescue/sos", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body
  });
  if (response.status === 201) {
    assert.equal(typeof payload?.reportId, "string", "201 response must include reportId");
    acknowledged.push(payload.reportId);
  }
  if (response.status === 429) {
    throw new Error(
      "Gateway rate limit reached. Wait for the IP window to reset or set SOS_RATE_LIMIT_PER_MINUTE=120 in .env and recreate the gateway."
    );
  }
  if (response.status !== 201 && response.status !== 503) {
    throw new Error(
      `Unexpected SOS response ${response.status}: ${payload?.code ?? "no error code"}`
    );
  }
  return response.status;
}

try {
  assert.ok(intervalMs >= 500, "SOS_INTERVAL_MS must be at least 500 ms");
  assert.ok(deadlineMs >= 30000, "FAILOVER_TIMEOUT_MS must be at least 30000 ms");
  const baselineStatus = await sendSos(0);
  assert.equal(baselineStatus, 201, `Baseline SOS returned HTTP ${baselineStatus}`);
  console.log("Baseline SOS acknowledged. Stop rescue-geo-1 now (or use --stop-replica).");

  if (autoStop) {
    replicaStopped = true;
    compose(["stop", "rescue-geo-1"]);
  }

  const startedAt = performance.now();
  const deadline = startedAt + deadlineMs;
  let sequence = 1;
  let firstFailureAt = null;
  let consecutiveSuccesses = 0;
  let recoveredAt = null;

  while (performance.now() < deadline) {
    const requestStartedAt = performance.now();
    const status = await sendSos(sequence);
    sequence += 1;

    if (status === 503 && firstFailureAt === null) {
      firstFailureAt = requestStartedAt;
      console.log("First rescue route failure observed; measuring failover.");
    }
    if (status === 201 && firstFailureAt !== null) {
      consecutiveSuccesses += 1;
      if (consecutiveSuccesses === 3) {
        recoveredAt = performance.now();
        break;
      }
    } else {
      consecutiveSuccesses = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  assert.ok(firstFailureAt !== null, "No 503 observed; stop rescue-geo-1 during the run");
  assert.ok(recoveredAt !== null, "Rescue gateway did not stabilize before the timeout");
  const recoveryMs = recoveredAt - firstFailureAt;
  assert.ok(recoveryMs < 30000, `Failover took ${recoveryMs.toFixed(0)} ms (target < 30000 ms)`);

  const stored = await rescuePool.query(
    "SELECT id::text FROM rescue.sos_reports WHERE id = ANY($1::uuid[])",
    [acknowledged]
  );
  const storedIds = new Set(stored.rows.map((row) => row.id));
  const lost = acknowledged.filter((reportId) => !storedIds.has(reportId));
  assert.equal(storedIds.size, acknowledged.length, "Acknowledged IDs must be unique");
  assert.deepEqual(lost, [], "Every acknowledged SOS must exist in PostgreSQL");
  console.log(
    `QAS-5 passed: recovery=${recoveryMs.toFixed(0)} ms; ${acknowledged.length}/${acknowledged.length} acknowledged reports persisted.`
  );
} finally {
  if (replicaStopped) {
    try {
      compose(["up", "-d", "rescue-geo-1"]);
    } catch (error) {
      console.error("Could not restart rescue-geo-1 automatically:", error.message);
    }
  }
  await rescuePool.end();
}
