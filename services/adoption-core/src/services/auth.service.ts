import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AppError } from "../errors";
import { UserRepository } from "../repositories/user.repository";
import { SafeUser, UserRecord } from "../types";

function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    verified: user.verified
  };
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly jwtSecret: string
  ) {}

  async register(input: unknown): Promise<{ user: SafeUser; token: string }> {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      typeof (input as Record<string, unknown>).email !== "string" ||
      typeof (input as Record<string, unknown>).password !== "string"
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Email and password are required");
    }

    const body = input as { email: string; password: string };
    const email = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError(400, "VALIDATION_FAILED", "A valid email is required");
    }
    if (body.password.length < 8 || body.password.length > 128) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "Password must contain between 8 and 128 characters"
      );
    }

    if (await this.users.findByEmail(email)) {
      throw new AppError(409, "CONFLICT", "An account with this email already exists");
    }

    try {
      const passwordHash = await bcrypt.hash(body.password, 12);
      const user = await this.users.create(email, passwordHash);
      return { user: toSafeUser(user), token: this.issueToken(user) };
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new AppError(409, "CONFLICT", "An account with this email already exists");
      }
      throw error;
    }
  }

  async login(input: unknown): Promise<{ user: SafeUser; token: string }> {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      typeof (input as Record<string, unknown>).email !== "string" ||
      typeof (input as Record<string, unknown>).password !== "string"
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Email and password are required");
    }

    const body = input as { email: string; password: string };
    const user = await this.users.findByEmail(body.email.trim().toLowerCase());
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      throw new AppError(401, "UNAUTHENTICATED", "Invalid email or password");
    }
    return { user: toSafeUser(user), token: this.issueToken(user) };
  }

  private issueToken(user: UserRecord): string {
    return jwt.sign(
      { userId: user.id, role: user.role },
      this.jwtSecret,
      { expiresIn: "15m" }
    );
  }
}
