export type GatewayErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "TOO_MANY_REQUESTS"
  | "UNAVAILABLE";

export function sendError(
  res: import("express").Response,
  status: number,
  code: GatewayErrorCode,
  message: string
): void {
  res.status(status).json({ code, message });
}
