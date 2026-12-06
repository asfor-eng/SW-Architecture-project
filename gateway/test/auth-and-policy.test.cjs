const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { verifyRequest } = require("../dist/auth");
const { matchPolicy } = require("../dist/route-policy");

const secret = "unit-test-secret";
const userId = "10000000-0000-4000-8000-000000000002";

function requestWithAuthorization(authorization) {
  return {
    get(name) {
      return name.toLowerCase() === "authorization" ? authorization : undefined;
    }
  };
}

test("gateway verifies bearer identity and rejects invalid or expired tokens", () => {
  const token = jwt.sign({ userId, role: "SHELTER" }, secret, { expiresIn: "1m" });
  assert.deepEqual(verifyRequest(requestWithAuthorization(`Bearer ${token}`), secret), {
    present: true,
    user: { userId, role: "SHELTER" }
  });
  assert.deepEqual(verifyRequest(requestWithAuthorization(undefined), secret), {
    present: false
  });
  assert.equal(
    verifyRequest(requestWithAuthorization("Bearer invalid"), secret).user,
    null
  );
  const expired = jwt.sign({ userId, role: "SHELTER" }, secret, { expiresIn: -1 });
  assert.equal(
    verifyRequest(requestWithAuthorization(`Bearer ${expired}`), secret).user,
    null
  );
});

test("gateway role policies match schema creation and anonymous SOS access", () => {
  assert.deepEqual(
    matchPolicy("POST", "/api/v1/core/species/species-id/fields"),
    { roles: ["SHELTER", "ADMIN"], allowAnonymous: false }
  );
  assert.deepEqual(matchPolicy("POST", "/api/v1/rescue/sos"), {
    roles: null,
    allowAnonymous: true
  });
  assert.equal(matchPolicy("GET", "/api/v1/core/unknown"), null);
});
