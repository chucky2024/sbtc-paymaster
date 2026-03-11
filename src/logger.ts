/**
 * sBTC Paymaster — Structured Logger
 *
 * Uses pino for JSON-structured logging in production,
 * pretty-printed in development.
 */

import pino from "pino";
import { config } from "./config";

export const logger = pino({
  level: config.logLevel,
  transport:
    config.env === "development"
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,
  base: { service: "sbtc-paymaster" },
  serializers: pino.stdSerializers,
});

export type Logger = typeof logger;
