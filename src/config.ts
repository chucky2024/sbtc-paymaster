/**
 * sBTC Paymaster — Configuration
 *
 * All configuration is loaded from environment variables with sensible defaults.
 */

const toInt = (val: string | undefined, fallback: number): number => {
  const parsed = parseInt(val ?? "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

export const config = {
  /** Server port */
  port: toInt(process.env.PORT, 3100),

  /** Node environment */
  env: (process.env.NODE_ENV || "development") as
    | "development"
    | "production"
    | "test",

  /** Stacks network */
  network: (process.env.STACKS_NETWORK || "testnet") as "mainnet" | "testnet",

  /** Log level */
  logLevel: process.env.LOG_LEVEL || "info",

  /** Initial STX float in micro-STX (default: 100K STX) */
  stxFloat: toInt(process.env.STX_FLOAT, 100_000_000_000),

  /** sBTC/STX exchange rate in micro-STX per satoshi */
  exchangeRate: toInt(process.env.EXCHANGE_RATE, 5000),

  /** Fee margin in basis points (default: 200 = 2%) */
  marginBps: toInt(process.env.MARGIN_BPS, 200),

  /** Daily per-user limit in micro-STX (default: 10K STX) */
  dailyUserLimit: toInt(process.env.DAILY_USER_LIMIT, 10_000_000_000),

  /** Max single sponsorship in micro-STX (default: 1K STX) */
  maxSponsorAmount: toInt(process.env.MAX_SPONSOR_AMOUNT, 1_000_000_000),

  /** Rate limit: max requests per window */
  rateLimitMax: toInt(process.env.RATE_LIMIT_MAX, 100),

  /** Rate limit: window in ms (default: 15 minutes) */
  rateLimitWindowMs: toInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),

  /** API key for admin endpoints (required in production) */
  apiKey: process.env.API_KEY || "",

  /** CORS allowed origins (comma-separated, default: *) */
  corsOrigins: process.env.CORS_ORIGINS || "*",

  /** Paymaster contract address */
  contractAddress:
    process.env.CONTRACT_ADDRESS || "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM.sbtc-paymaster",
} as const;

export type Config = typeof config;
