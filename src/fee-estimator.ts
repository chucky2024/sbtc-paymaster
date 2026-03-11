/**
 * sBTC Paymaster — Fee Estimation Engine
 *
 * Estimates STX transaction fees and converts to sBTC equivalent
 * using real-time exchange rates from DEX pools.
 */

import { FeeEstimate } from "./types";

// Fee tiers based on Stacks fee estimation percentiles
const FEE_TIERS = {
  low: { multiplier: 1.0, percentile: "5th", estimatedBlocks: 6 },
  medium: { multiplier: 1.5, percentile: "50th", estimatedBlocks: 2 },
  high: { multiplier: 2.5, percentile: "95th", estimatedBlocks: 1 },
};

// Simulated base fee rate (micro-STX per byte)
// In production: fetched from GET /v2/fees/transfer or /v2/fees/transaction
const BASE_FEE_RATE = 200; // micro-STX

// Average transaction sizes by type (bytes)
const TX_SIZES: Record<string, number> = {
  "token-transfer": 180,
  "contract-call": 350,
  "smart-contract": 2000,
  default: 300,
};

export class FeeEstimator {
  private exchangeRate: number; // micro-STX per satoshi
  private marginBps: number;

  constructor(exchangeRate: number = 5000, marginBps: number = 200) {
    this.exchangeRate = exchangeRate;
    this.marginBps = marginBps;
  }

  /**
   * Estimate the sBTC fee for a transaction
   */
  estimate(
    txType: string = "contract-call",
    tier: "low" | "medium" | "high" = "medium"
  ): FeeEstimate {
    const txSize = TX_SIZES[txType] || TX_SIZES.default;
    const tierConfig = FEE_TIERS[tier];

    // Calculate STX fee
    const stxFee = Math.ceil(BASE_FEE_RATE * txSize * tierConfig.multiplier);

    // Convert to sBTC (satoshis)
    const baseSbtc = Math.ceil((stxFee * 1e8) / this.exchangeRate);
    const margin = Math.ceil((baseSbtc * this.marginBps) / 10000);
    const sbtcCost = baseSbtc + margin;

    return {
      stxFee,
      sbtcCost,
      marginBps: this.marginBps,
      exchangeRate: this.exchangeRate,
      tier,
      estimatedBlocks: tierConfig.estimatedBlocks,
    };
  }

  /**
   * Estimate all three tiers at once
   */
  estimateAllTiers(txType: string = "contract-call"): {
    low: FeeEstimate;
    medium: FeeEstimate;
    high: FeeEstimate;
  } {
    return {
      low: this.estimate(txType, "low"),
      medium: this.estimate(txType, "medium"),
      high: this.estimate(txType, "high"),
    };
  }

  /**
   * Update the exchange rate (called by price oracle)
   */
  updateExchangeRate(newRate: number): void {
    if (newRate <= 0) throw new Error("Exchange rate must be positive");
    this.exchangeRate = newRate;
  }

  /**
   * Get current exchange rate
   */
  getExchangeRate(): number {
    return this.exchangeRate;
  }

  /**
   * Format satoshis to human-readable sBTC
   */
  static formatSbtc(sats: number): string {
    return (sats / 1e8).toFixed(8);
  }

  /**
   * Format micro-STX to human-readable STX
   */
  static formatStx(microStx: number): string {
    return (microStx / 1e6).toFixed(6);
  }
}
