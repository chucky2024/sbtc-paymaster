/**
 * sBTC Paymaster — Shared Types
 */

export interface SponsorRequest {
  /** The raw unsigned transaction hex from the user */
  unsignedTx: string;
  /** The user's Stacks address */
  senderAddress: string;
  /** Optional: user-specified max sBTC fee they're willing to pay */
  maxSbtcFee?: number;
}

export interface FeeEstimate {
  /** Estimated STX fee in micro-STX */
  stxFee: number;
  /** sBTC cost in satoshis (including margin) */
  sbtcCost: number;
  /** Margin applied (basis points) */
  marginBps: number;
  /** Current sBTC/STX exchange rate */
  exchangeRate: number;
  /** Fee tier used */
  tier: "low" | "medium" | "high";
  /** Estimated confirmation time */
  estimatedBlocks: number;
}

export interface SponsorResult {
  /** Whether sponsorship was successful */
  success: boolean;
  /** The sponsored transaction ID */
  txId?: string;
  /** sBTC amount charged */
  sbtcCharged?: number;
  /** STX amount sponsored */
  stxSponsored?: number;
  /** Error message if failed */
  error?: string;
  /** Receipt ID from the smart contract */
  receiptId?: number;
}

export interface PaymasterStats {
  /** Total sBTC fees collected (sats) */
  totalFeesCollected: number;
  /** Total transactions sponsored */
  totalSponsored: number;
  /** Current exchange rate */
  exchangeRate: number;
  /** Available STX float for sponsoring */
  stxFloat: number;
  /** Whether paymaster is paused */
  paused: boolean;
  /** Supported fee tiers */
  feeTiers: {
    low: FeeEstimate;
    medium: FeeEstimate;
    high: FeeEstimate;
  };
}

export interface PaymasterConfig {
  /** Port for the relay server */
  port: number;
  /** Stacks network (mainnet/testnet) */
  network: "mainnet" | "testnet";
  /** Paymaster contract address */
  contractAddress: string;
  /** Margin in basis points (100 = 1%) */
  marginBps: number;
  /** Maximum single sponsorship in micro-STX */
  maxSponsorAmount: number;
  /** Daily per-user limit in micro-STX */
  dailyUserLimit: number;
}
