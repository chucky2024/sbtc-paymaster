/**
 * sBTC Paymaster — Relay Server
 *
 * Production-grade REST API with:
 *   - Structured logging (pino)
 *   - Input validation (zod)
 *   - Security headers (helmet)
 *   - CORS
 *   - Rate limiting
 *   - Request ID tracking
 *   - Graceful shutdown
 *   - Global error handling
 */

import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { config } from "./config";
import { logger } from "./logger";
import { SponsorshipEngine } from "./sponsor";
import { FeeEstimator } from "./fee-estimator";
import {
  sponsorRequestSchema,
  estimateQuerySchema,
} from "./schemas";
import {
  requestId,
  requestLogger,
  validateBody,
  validateQuery,
  requireApiKey,
  errorHandler,
  notFoundHandler,
} from "./middleware";
import { AppError, ValidationError } from "./errors";

// ── App Setup ───────────────────────────────────────────────

const app = express();

// Security headers
app.use(helmet());

// CORS
const corsOrigins =
  config.corsOrigins === "*"
    ? "*"
    : config.corsOrigins.split(",").map((o) => o.trim());
app.use(cors({ origin: corsOrigins }));

// Rate limiting
app.use(
  rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: "RATE_LIMIT", message: "Too many requests" },
    },
  }),
);

// Body parsing
app.use(express.json({ limit: "10kb" }));

// Request ID & logging
app.use(requestId);
app.use(requestLogger);

// Trust proxy (for rate limiting behind reverse proxy)
app.set("trust proxy", 1);

// ── Engine ──────────────────────────────────────────────────

const engine = new SponsorshipEngine({
  stxFloat: config.stxFloat,
  exchangeRate: config.exchangeRate,
  marginBps: config.marginBps,
  dailyUserLimit: config.dailyUserLimit,
  maxSponsorAmount: config.maxSponsorAmount,
});

// ── API Routes ──────────────────────────────────────────────

/**
 * POST /api/sponsor
 * Submit a transaction for sBTC-paid sponsorship
 */
app.post(
  "/api/sponsor",
  validateBody(sponsorRequestSchema),
  async (req, res, next) => {
    try {
      const result = await engine.sponsor(req.body);

      if (result.success) {
        logger.info({
          reqId: req.id,
          event: "sponsor.success",
          txId: result.txId,
          sbtcCharged: result.sbtcCharged,
          stxSponsored: result.stxSponsored,
          sender: req.body.senderAddress,
        });
      } else {
        logger.warn({
          reqId: req.id,
          event: "sponsor.rejected",
          error: result.error,
          sender: req.body.senderAddress,
        });
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/estimate
 * Get fee estimates for a transaction type
 */
app.get(
  "/api/estimate",
  validateQuery(estimateQuerySchema),
  (req, res) => {
    const { txType, tier, all } = req.query as {
      txType: string;
      tier: "low" | "medium" | "high";
      all?: string;
    };

    if (all === "true") {
      const estimates = engine.estimateAllTiers(txType);
      res.json({
        txType,
        estimates: Object.fromEntries(
          Object.entries(estimates).map(([t, est]) => [
            t,
            {
              ...est,
              sbtcFormatted: FeeEstimator.formatSbtc(est.sbtcCost),
              stxFormatted: FeeEstimator.formatStx(est.stxFee),
            },
          ]),
        ),
      });
    } else {
      const estimate = engine.estimateFee(txType, tier);
      res.json({
        txType,
        ...estimate,
        sbtcFormatted: FeeEstimator.formatSbtc(estimate.sbtcCost),
        stxFormatted: FeeEstimator.formatStx(estimate.stxFee),
      });
    }
  },
);

/**
 * GET /api/stats
 * Paymaster statistics
 */
app.get("/api/stats", (_req, res) => {
  const stats = engine.getStats();
  res.json({
    ...stats,
    totalFeesFormatted: FeeEstimator.formatSbtc(stats.totalFeesCollected),
    stxFloatFormatted: FeeEstimator.formatStx(stats.stxFloat),
  });
});

/**
 * GET /api/history/:address
 * User sponsorship history
 */
app.get("/api/history/:address", (req, res, next) => {
  const { address } = req.params;
  if (!/^S[A-Z0-9]{30,40}$/.test(address)) {
    return next(new ValidationError("Invalid Stacks address format"));
  }

  const history = engine.getUserHistory(address);
  res.json({
    address,
    totalSponsorships: history.length,
    history: history.map((h) => ({
      ...h,
      sbtcFormatted: FeeEstimator.formatSbtc(h.sbtcPaid),
      stxFormatted: FeeEstimator.formatStx(h.stxSponsored),
    })),
  });
});

/**
 * GET /api/health
 * Health check (liveness)
 */
app.get("/api/health", (_req, res) => {
  const stats = engine.getStats();
  const healthy = !stats.paused && stats.stxFloat > 0;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? "ok" : "degraded",
    version: "1.0.0",
    paused: stats.paused,
    stxFloatAvailable: stats.stxFloat > 0,
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/ready
 * Readiness check (for k8s/load balancers)
 */
app.get("/api/ready", (_req, res) => {
  res.json({ ready: true });
});

// ── Admin Routes (API key protected) ────────────────────────

app.post("/api/admin/pause", requireApiKey, (req, res) => {
  const { paused } = req.body;
  if (typeof paused !== "boolean") {
    throw new ValidationError("'paused' must be a boolean");
  }
  engine.setPaused(paused);
  logger.info({ event: "admin.pause", paused });
  res.json({ success: true, paused });
});

app.post("/api/admin/exchange-rate", requireApiKey, (req, res) => {
  const { rate } = req.body;
  if (typeof rate !== "number" || rate <= 0) {
    throw new ValidationError("'rate' must be a positive number");
  }
  engine.updateExchangeRate(rate);
  logger.info({ event: "admin.exchange_rate", rate });
  res.json({ success: true, exchangeRate: rate });
});

app.post("/api/admin/deposit", requireApiKey, (req, res) => {
  const { amount } = req.body;
  if (typeof amount !== "number" || amount <= 0) {
    throw new ValidationError("'amount' must be a positive number");
  }
  engine.depositStx(amount);
  logger.info({ event: "admin.deposit", amount });
  res.json({ success: true, deposited: amount });
});

// ── Error Handling ──────────────────────────────────────────

app.use(notFoundHandler);
app.use(errorHandler);

// ── Server Startup & Graceful Shutdown ──────────────────────

export function startServer(port: number = config.port) {
  const server = app.listen(port, () => {
    logger.info({
      event: "server.started",
      port,
      env: config.env,
      network: config.network,
      stxFloat: FeeEstimator.formatStx(config.stxFloat),
      marginBps: config.marginBps,
    });
  });

  // Graceful shutdown
  const shutdown = (signal: string) => {
    logger.info({ event: "server.shutdown", signal });
    server.close(() => {
      logger.info({ event: "server.closed" });
      process.exit(0);
    });

    // Force exit after 10s
    setTimeout(() => {
      logger.error({ event: "server.force_shutdown" });
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  return server;
}

// Start if run directly
if (require.main === module) {
  startServer();
}

export { app, engine };
