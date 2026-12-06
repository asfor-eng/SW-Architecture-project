import { Request } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";

export type UserRole = "PUBLIC" | "SHELTER" | "MEDICAL" | "ADMIN";

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
}

const roles: UserRole[] = ["PUBLIC", "SHELTER", "MEDICAL", "ADMIN"];
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function verifyRequest(
  req: Request,
  secret: string
): { present: false } | { present: true; user: AuthenticatedUser | null } {
  const authorization = req.get("authorization");
  if (!authorization) return { present: false };
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return { present: true, user: null };
  try {
    const decoded = jwt.verify(match[1], secret);
    if (
      typeof decoded === "string" ||
      typeof (decoded as JwtPayload).userId !== "string" ||
      !uuidPattern.test((decoded as JwtPayload).userId as string) ||
      !roles.includes((decoded as JwtPayload).role as UserRole)
    ) {
      return { present: true, user: null };
    }
    return {
      present: true,
      user: {
        userId: (decoded as JwtPayload).userId as string,
        role: (decoded as JwtPayload).role as UserRole
      }
    };
  } catch {
    return { present: true, user: null };
  }
}
