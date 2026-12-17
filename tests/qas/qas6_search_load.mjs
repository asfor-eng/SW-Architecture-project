import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

const baseUrl = (
  process.env.GATEWAY_URL ?? "http://localhost:8080"
).replace(/\/+$/, "");
const species = process.env.QAS_SPECIES ?? "Dog";
const filterKey = process.env.QAS_FILTER_KEY ?? "breed";
const filterValue = process.env.QAS_FILTER_VALUE ?? "Golden Retriever";
const virtualUsers = Number(process.env.VUS ?? 100);
const iterations = Number(process.env.ITERATIONS ?? 1000);
const durations = [];
let nextIteration = 0;
let failures = 0;

if (
  !Number.isSafeInteger(virtualUsers) ||
  virtualUsers < 1 ||
  !Number.isSafeInteger(iterations) ||
  iterations < 1
) {
  throw new Error("VUS and ITERATIONS must be positive integers");
}

async function worker() {
  while (true) {
    const iteration = nextIteration;
    nextIteration += 1;
    if (iteration >= iterations) return;

    const query = new URLSearchParams({
      species,
      [`attr.${filterKey}`]: filterValue,
      page: String((iteration % 500) + 1)
    });
    const started = performance.now();
    try {
      const response = await fetch(
        `${baseUrl}/api/v1/core/animals?${query}`,
        { signal: AbortSignal.timeout(10000) }
      );
      const payload = await response.json();
      durations.push(performance.now() - started);
      if (
        response.status !== 200 ||
        !Array.isArray(payload.animals) ||
        payload.animals.some((animal) => String(animal.attributes?.[filterKey]) !== filterValue)
      ) {
        failures += 1;
      }
    } catch (error) {
      durations.push(performance.now() - started);
      failures += 1;
      console.error(`Search request ${iteration + 1} failed: ${error.message}`);
    }
  }
}

await Promise.all(
  Array.from({ length: Math.min(virtualUsers, iterations) }, () => worker())
);
durations.sort((left, right) => left - right);
const p95 = durations[Math.min(durations.length - 1, Math.ceil(durations.length * 0.95) - 1)];
console.log(
  `QAS-6: ${durations.length} requests, ${virtualUsers} VUs, ${failures} failures, p95=${p95.toFixed(1)} ms`
);
assert.equal(failures, 0, "Filtered search returned errors or non-matching animals");
assert.ok(p95 < 500, `Filtered search p95 was ${p95.toFixed(1)} ms (target < 500 ms)`);
