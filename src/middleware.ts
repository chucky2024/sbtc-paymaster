/**
 * sBTC Paymaster — Middleware
 *
 * Express middleware for validation, auth, request IDs, and error handling.
 */

import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { ZodSchema, ZodError } from "zod";
import { config } from "./config";
import { logger } from "./logger";
import { AppError, AuthError, ValidationError } from "./errors";

// ── Request ID ──────────────────────────────────────────────

declare global {
  namespace Express {
    interface Request {
      id: string;
    }
  }
}

export function requestId(req: Request, _res: Response, next: NextFunction) {
  req.id = (req.headers["x-request-id"] as string) || randomUUID();
  next();
}

// ── Request Logging ─────────────────────────────────────────

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on("finish", () => {
    logger.info({
      reqId: req.id,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}

// ── Zod Validation ──────────────────────────────────────────

export function validateBody(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors
          .map((e) => `${e.path.join(".")}: ${e.message}`)
          .join("; ");
        next(new ValidationError(message));
      } else {
        next(err);
      }
    }
  };
}

export function validateQuery(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query) as any;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors
          .map((e) => `${e.path.join(".")}: ${e.message}`)
          .join("; ");
        next(new ValidationError(message));
      } else {
        next(err);
      }
    }
  };
}

// ── API Key Auth (admin endpoints) ──────────────────────────

export function requireApiKey(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  if (!config.apiKey) {
    // No API key configured — skip auth (dev mode)
    return next();
  }

  const key =
    req.headers["x-api-key"] ||
    req.headers.authorization?.replace("Bearer ", "");

  if (key !== config.apiKey) {
    return next(new AuthError("Invalid or missing API key"));
  }

  next();
}

// ── Global Error Handler ────────────────────────────────────

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    logger.warn({
      reqId: req.id,
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
    });

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  // Unexpected errors
  logger.error({
    reqId: req.id,
    err,
    message: "Unhandled error",
  });

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message:
        config.env === "production"
          ? "An unexpected error occurred"
          : err.message,
    },
  });
}

// ── 404 Handler ─────────────────────────────────────────────

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.path} not found`,
    },
  });
}
