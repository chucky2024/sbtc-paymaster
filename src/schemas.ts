/**
 * sBTC Paymaster — Request Validation Schemas (Zod)
 */

import { z } from "zod";

/** Stacks address: starts with SP (mainnet) or ST (testnet), 1-5 chars + alphanumeric */
const stacksAddress = z
  .string()
  .regex(
    /^S[A-Z0-9]{30,40}$/,
    "Invalid Stacks address format",
  );

export const sponsorRequestSchema = z.object({
  unsignedTx: z
    .string()
    .min(1, "Missing unsigned transaction")
    .regex(/^0x[0-9a-fA-F]+$/, "Invalid transaction hex format"),
  senderAddress: stacksAddress,
  maxSbtcFee: z.number().positive().optional(),
});

export const estimateQuerySchema = z.object({
  txType: z
    .enum(["token-transfer", "contract-call", "smart-contract"])
    .default("contract-call"),
  tier: z.enum(["low", "medium", "high"]).default("medium"),
  all: z.enum(["true", "false"]).optional(),
});

export const historyParamsSchema = z.object({
  address: stacksAddress,
});

export type SponsorRequestInput = z.infer<typeof sponsorRequestSchema>;
export type EstimateQueryInput = z.infer<typeof estimateQuerySchema>;
