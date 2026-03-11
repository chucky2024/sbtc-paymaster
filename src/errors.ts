/**
 * sBTC Paymaster — Error Classes
 */

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly code: string = "INTERNAL_ERROR",
    public readonly isOperational: boolean = true,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, "VALIDATION_ERROR");
    this.name = "ValidationError";
  }
}

export class RateLimitError extends AppError {
  constructor(message: string = "Rate limit exceeded") {
    super(message, 429, "RATE_LIMIT");
    this.name = "RateLimitError";
  }
}

export class AuthError extends AppError {
  constructor(message: string = "Unauthorized") {
    super(message, 401, "UNAUTHORIZED");
    this.name = "AuthError";
  }
}

export class PaymasterPausedError extends AppError {
  constructor() {
    super("Paymaster is currently paused", 503, "SERVICE_PAUSED");
    this.name = "PaymasterPausedError";
  }
}

export class InsufficientFloatError extends AppError {
  constructor() {
    super(
      "Paymaster STX float insufficient. Try again later.",
      503,
      "INSUFFICIENT_FLOAT",
    );
    this.name = "InsufficientFloatError";
  }
}
