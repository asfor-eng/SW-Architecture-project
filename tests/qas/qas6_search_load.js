import http from "k6/http";
import { check } from "k6";

const baseUrl = (__ENV.GATEWAY_URL || "http://localhost:8080").replace(/\/+$/, "");
const species = __ENV.QAS_SPECIES || "Dog";
const filterKey = __ENV.QAS_FILTER_KEY || "breed";
const filterValue = __ENV.QAS_FILTER_VALUE || "Golden Retriever";

export const options = {
  vus: Number(__ENV.VUS || 100),
  duration: __ENV.DURATION || "30s",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    checks: ["rate==1"]
  }
};

export default function () {
  const query = new URLSearchParams({
    species,
    [`attr.${filterKey}`]: filterValue,
    page: "1"
  });
  const response = http.get(
    `${baseUrl}/api/v1/core/animals?${query.toString()}`,
    { tags: { name: "filtered-animal-search" } }
  );
  let matches = false;
  try {
    const payload = response.json();
    matches =
      Array.isArray(payload.animals) &&
      payload.animals.every((animal) => animal.attributes?.[filterKey] === filterValue);
  } catch {
    matches = false;
  }
  check(response, {
    "search returns HTTP 200": (res) => res.status === 200,
    "all returned animals satisfy the filter": () => matches
  });
}
