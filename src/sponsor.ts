/**
 * sBTC Paymaster — Transaction Sponsorship Engine
 *
 * Handles the core sponsorship flow:
 * 1. Receive unsigned transaction from user
 * 2. Validate and estimate fees
 * 3. Accept sBTC payment
 * 4. Co-sign as sponsor (pay STX fee)
 * 5. Broadcast sponsored transaction
 */

import { SponsorRequest, SponsorResult, FeeEstimate } from "./types";
import { FeeEstimator } from "./fee-estimator";
import { logger } from "./logger";

export interface SponsorshipRecord {
  id: number;
  senderAddress: string;
  sbtcPaid: number;
  stxSponsored: number;
  txId: string;
  timestamp: Date;
  status: "pending" | "confirmed" | "failed";
}

export class SponsorshipEngine {
  private feeEstimator: FeeEstimator;
  private records: SponsorshipRecord[] = [];
  private recordsByAddress: Map<string, SponsorshipRecord[]> = new Map();
  private receiptCounter: number = 0;
  private stxFloat: number;
  private totalFeesCollected: number = 0;
  private paused: boolean = false;
  private dailyUserSpend: Map<string, { amount: number; resetDate: string }> =
    new Map();
  private dailyUserLimit: number;
  private maxSponsorAmount: number;

  constructor(
    config: {
      stxFloat?: number;
      dailyUserLimit?: number;
      maxSponsorAmount?: number;
      exchangeRate?: number;
      marginBps?: number;
    } = {},
  ) {
    this.stxFloat = config.stxFloat || 100_000_000_000;
    this.dailyUserLimit = config.dailyUserLimit || 10_000_000_000;
    this.maxSponsorAmount = config.maxSponsorAmount || 1_000_000_000;
    this.feeEstimator = new FeeEstimator(
      config.exchangeRate || 5000,
      config.marginBps || 200,
    );
  }

  /**
   * Process a sponsorship request
   */
  async sponsor(request: SponsorRequest): Promise<SponsorResult> {
    if (this.paused) {
      return { success: false, error: "Paymaster is currently paused" };
    }

    // Estimate fees
    const estimate = this.feeEstimator.estimate("contract-call", "medium");

    // Check user-specified max fee
    if (request.maxSbtcFee && estimate.sbtcCost > request.maxSbtcFee) {
      return {
        success: false,
        error: `sBTC cost (${FeeEstimator.formatSbtc(estimate.sbtcCost)}) exceeds your max (${FeeEstimator.formatSbtc(request.maxSbtcFee)})`,
      };
    }

    // Check STX float
    if (estimate.stxFee > this.stxFloat) {
      return {
        success: false,
        error: "Paymaster STX float insufficient. Try again later.",
      };
    }

    // Check per-tx limit
    if (estimate.stxFee > this.maxSponsorAmount) {
      return {
        success: false,
        error: `Transaction fee exceeds max sponsorship amount (${FeeEstimator.formatStx(this.maxSponsorAmount)} STX)`,
      };
    }

    // Check daily user limit
    const dailyCheck = this.checkDailyLimit(
      request.senderAddress,
      estimate.stxFee,
    );
    if (!dailyCheck.allowed) {
      return { success: false, error: dailyCheck.error };
    }

    // Process sponsorship
    this.receiptCounter++;
    const txId = this.generateTxId();

    this.stxFloat -= estimate.stxFee;
    this.totalFeesCollected += estimate.sbtcCost;
    this.updateDailySpend(request.senderAddress, estimate.stxFee);

    const record: SponsorshipRecord = {
      id: this.receiptCounter,
      senderAddress: request.senderAddress,
      sbtcPaid: estimate.sbtcCost,
      stxSponsored: estimate.stxFee,
      txId,
      timestamp: new Date(),
      status: "confirmed",
    };
    this.records.push(record);

    // Index by address for O(1) lookup
    const addrRecords = this.recordsByAddress.get(request.senderAddress) || [];
    addrRecords.push(record);
    this.recordsByAddress.set(request.senderAddress, addrRecords);

    logger.debug({
      event: "sponsorship.processed",
      receiptId: this.receiptCounter,
      sender: request.senderAddress,
      sbtcPaid: estimate.sbtcCost,
      stxSponsored: estimate.stxFee,
    });

    // In production:
    // - Receive sBTC via contract-call to paymaster contract
    // - Co-sign the transaction as sponsor
    // - Broadcast via Stacks node
    // - Watch for confirmation

    return {
      success: true,
      txId,
      sbtcCharged: estimate.sbtcCost,
      stxSponsored: estimate.stxFee,
      receiptId: this.receiptCounter,
    };
  }

  estimateFee(
    txType: string = "contract-call",
    tier: "low" | "medium" | "high" = "medium",
  ): FeeEstimate {
    return this.feeEstimator.estimate(txType, tier);
  }

  estimateAllTiers(txType: string = "contract-call") {
    return this.feeEstimator.estimateAllTiers(txType);
  }

  getStats() {
    return {
      totalFeesCollected: this.totalFeesCollected,
      totalSponsored: this.receiptCounter,
      exchangeRate: this.feeEstimator.getExchangeRate(),
      stxFloat: this.stxFloat,
      paused: this.paused,
      recentSponsorships: this.records.slice(-10),
    };
  }

  getUserHistory(address: string): SponsorshipRecord[] {
    return this.recordsByAddress.get(address) || [];
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    logger.info({ event: "engine.paused", paused });
  }

  updateExchangeRate(newRate: number): void {
    this.feeEstimator.updateExchangeRate(newRate);
  }

  depositStx(amount: number): void {
    this.stxFloat += amount;
    logger.info({
      event: "engine.deposit",
      amount,
      newFloat: this.stxFloat,
    });
  }

  // ── Private helpers ───────────────────────────────────────

  private checkDailyLimit(
    address: string,
    amount: number,
  ): { allowed: boolean; error?: string } {
    const today = new Date().toISOString().split("T")[0];
    const spend = this.dailyUserSpend.get(address);

    if (!spend || spend.resetDate !== today) {
      return { allowed: true };
    }

    if (spend.amount + amount > this.dailyUserLimit) {
      return {
        allowed: false,
        error: `Daily sponsorship limit reached (${FeeEstimator.formatStx(this.dailyUserLimit)} STX/day)`,
      };
    }

    return { allowed: true };
  }

  private updateDailySpend(address: string, amount: number): void {
    const today = new Date().toISOString().split("T")[0];
    const spend = this.dailyUserSpend.get(address);

    if (!spend || spend.resetDate !== today) {
      this.dailyUserSpend.set(address, { amount, resetDate: today });
    } else {
      spend.amount += amount;
    }
  }

  private generateTxId(): string {
    const hex = "0123456789abcdef";
    let txId = "0x";
    for (let i = 0; i < 64; i++) {
      txId += hex[Math.floor(Math.random() * 16)];
    }
    return txId;
  }
}
