import http from "node:http";
import https from "node:https";
import { Request, Response } from "express";
import { AuthenticatedUser } from "./auth";
import { sendError } from "./errors";

const hopByHopHeaders = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);

export function proxyRequest(
  req: Request,
  res: Response,
  target: string,
  user: AuthenticatedUser | null,
  upstreamPath = req.originalUrl
): void {
  let destination: URL;
  try {
    destination = new URL(target);
  } catch {
    sendError(res, 503, "UNAVAILABLE", "The requested service is unavailable");
    return;
  }
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const headers: http.OutgoingHttpHeaders = { ...req.headers, host: destination.host };
  for (const header of [
    "x-user-id",
    "x-user-role",
    "x-forwarded-for",
    "x-real-ip",
    "x-client-ip",
    "x-internal-token"
  ]) {
    delete headers[header];
  }
  for (const header of hopByHopHeaders) delete headers[header];
  delete headers.expect;
  headers["x-forwarded-for"] = clientIp;
  headers["x-real-ip"] = clientIp;
  headers["x-client-ip"] = clientIp;
  if (process.env.INTERNAL_TOKEN) headers["x-internal-token"] = process.env.INTERNAL_TOKEN;
  if (user) {
    headers["x-user-id"] = user.userId;
    headers["x-user-role"] = user.role;
  }

  const client = destination.protocol === "https:" ? https : http;
  const upstream = client.request(
    {
      protocol: destination.protocol,
      hostname: destination.hostname,
      port: destination.port || undefined,
      method: req.method,
      path: upstreamPath,
      headers
    },
    (upstreamResponse) => {
      const responseHeaders = { ...upstreamResponse.headers };
      for (const header of hopByHopHeaders) delete responseHeaders[header];
      res.writeHead(upstreamResponse.statusCode ?? 502, responseHeaders);
      upstreamResponse.pipe(res);
    }
  );
  upstream.setTimeout(10_000, () => {
    upstream.destroy(new Error("Upstream request timed out"));
  });
  upstream.on("error", (error) => {
    if (res.headersSent) {
      res.destroy(error);
      return;
    }
    sendError(res, 503, "UNAVAILABLE", "The requested service is unavailable");
  });
  req.pipe(upstream);
}
