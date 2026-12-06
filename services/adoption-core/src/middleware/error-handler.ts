import { ErrorRequestHandler } from "express";
import multer from "multer";
import { AppError } from "../errors";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) {
    res.destroy();
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  if (error instanceof multer.MulterError) {
    res
      .status(400)
      .json({ code: "VALIDATION_FAILED", message: "Invalid photo upload" });
    return;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    res
      .status(409)
      .json({ code: "CONFLICT", message: "A record with the same unique value exists" });
    return;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23503"
  ) {
    res
      .status(400)
      .json({ code: "VALIDATION_FAILED", message: "A referenced record does not exist" });
    return;
  }
  if (error instanceof SyntaxError && "status" in error && error.status === 400) {
    res
      .status(400)
      .json({ code: "VALIDATION_FAILED", message: "Request body contains invalid JSON" });
    return;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  ) {
    res
      .status(400)
      .json({ code: "VALIDATION_FAILED", message: "Request body is too large" });
    return;
  }

  console.error("adoption-core request failed", error);
  res
    .status(503)
    .json({ code: "UNAVAILABLE", message: "The service is temporarily unavailable" });
};
