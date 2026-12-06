import { UserRole } from "./auth";

export interface RoutePolicy {
  roles: UserRole[] | null;
  allowAnonymous: boolean;
}

interface PolicyEntry extends RoutePolicy {
  method: string;
  path: RegExp;
}

const policies: PolicyEntry[] = [
  {
    method: "POST",
    path: /^\/api\/v1\/core\/auth\/(?:register|login)$/,
    roles: null,
    allowAnonymous: true
  },
  {
    method: "GET",
    path: /^\/api\/v1\/core\/species$/,
    roles: null,
    allowAnonymous: true
  },
  {
    method: "GET",
    path: /^\/api\/v1\/core\/species\/[^/]+\/schema$/,
    roles: null,
    allowAnonymous: true
  },
  {
    method: "POST",
    path: /^\/api\/v1\/core\/species\/[^/]+\/fields$/,
    roles: ["SHELTER", "ADMIN"],
    allowAnonymous: false
  },
  {
    method: "GET",
    path: /^\/api\/v1\/core\/animals$/,
    roles: null,
    allowAnonymous: true
  },
  {
    method: "POST",
    path: /^\/api\/v1\/core\/animals$/,
    roles: ["SHELTER"],
    allowAnonymous: false
  },
  {
    method: "PATCH",
    path: /^\/api\/v1\/core\/animals\/[^/]+$/,
    roles: ["SHELTER"],
    allowAnonymous: false
  },
  {
    method: "POST",
    path: /^\/api\/v1\/core\/animals\/[^/]+\/photos$/,
    roles: ["SHELTER"],
    allowAnonymous: false
  },
  {
    method: "POST",
    path: /^\/api\/v1\/core\/applications$/,
    roles: ["PUBLIC"],
    allowAnonymous: false
  },
  {
    method: "PATCH",
    path: /^\/api\/v1\/core\/applications\/[^/]+\/status$/,
    roles: ["SHELTER"],
    allowAnonymous: false
  },
  {
    method: "POST",
    path: /^\/api\/v1\/rescue\/sos$/,
    roles: null,
    allowAnonymous: true
  },
  {
    method: "PATCH",
    path: /^\/api\/v1\/rescue\/sos\/[^/]+\/accept$/,
    roles: ["SHELTER"],
    allowAnonymous: false
  },
  {
    method: "POST",
    path: /^\/api\/v1\/rescue\/lost-found$/,
    roles: ["PUBLIC", "SHELTER"],
    allowAnonymous: false
  },
  {
    method: "GET",
    path: /^\/api\/v1\/rescue\/lost-found$/,
    roles: null,
    allowAnonymous: true
  }
];

export function matchPolicy(method: string, path: string): RoutePolicy | null {
  const policy = policies.find(
    (candidate) =>
      candidate.method === method.toUpperCase() && candidate.path.test(path)
  );
  return policy
    ? { roles: policy.roles, allowAnonymous: policy.allowAnonymous }
    : null;
}
