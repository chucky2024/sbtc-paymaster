/**
 * sBTC Paymaster SDK
 *
 * Client SDK for dApps to integrate sBTC gas abstraction.
 *
 * Usage:
 *   import { PaymasterSDK } from 'sbtc-paymaster';
 *
 *   const paymaster = new PaymasterSDK('https://paymaster.example.com');
 *
 *   // Estimate fee before sending
 *   const estimate = await paymaster.estimateFee('contract-call');
 *   console.log(`Cost: ${estimate.sbtcFormatted} sBTC`);
 *
 *   // Sponsor a transaction
 *   const result = await paymaster.sponsorTransaction({
 *     unsignedTx: '0x...',
 *     senderAddress: 'SP...',
 *   });
 */

import { FeeEstimate, SponsorRequest, SponsorResult } from "./types";

export class PaymasterSDK {
  private baseUrl: string;
  private timeout: number;

  constructor(baseUrl: string, options?: { timeout?: number }) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeout = options?.timeout || 30000;
  }

  /**
   * Get fee estimate for a transaction type
   */
  async estimateFee(
    txType: string = "contract-call",
    tier: "low" | "medium" | "high" = "medium"
  ): Promise<FeeEstimate & { sbtcFormatted: string; stxFormatted: string }> {
    const res = await this.fetch(
      `/api/estimate?txType=${txType}&tier=${tier}`
    );
    return res;
  }

  /**
   * Get all fee tiers at once
   */
  async estimateAllTiers(txType: string = "contract-call"): Promise<{
    low: FeeEstimate;
    medium: FeeEstimate;
    high: FeeEstimate;
  }> {
    const res = await this.fetch(
      `/api/estimate?txType=${txType}&all=true`
    );
    return res.estimates;
  }

  /**
   * Submit a transaction for sBTC-paid sponsorship
   */
  async sponsorTransaction(
    request: SponsorRequest
  ): Promise<SponsorResult> {
    const res = await this.fetch("/api/sponsor", {
      method: "POST",
      body: request,
    });
    return res;
  }

  /**
   * Get paymaster statistics
   */
  async getStats(): Promise<{
    totalFeesCollected: number;
    totalSponsored: number;
    exchangeRate: number;
    stxFloat: number;
    paused: boolean;
    totalFeesFormatted: string;
    stxFloatFormatted: string;
  }> {
    return this.fetch("/api/stats");
  }

  /**
   * Get sponsorship history for a user
   */
  async getUserHistory(
    address: string
  ): Promise<{ address: string; totalSponsorships: number; history: any[] }> {
    return this.fetch(`/api/history/${address}`);
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{
    status: string;
    version: string;
    paused: boolean;
  }> {
    return this.fetch("/api/health");
  }

  // ---- Private ----

  private async fetch(
    path: string,
    options?: { method?: string; body?: any }
  ): Promise<any> {
    const url = `${this.baseUrl}${path}`;
    const fetchOptions: RequestInit = {
      method: options?.method || "GET",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(this.timeout),
    };

    if (options?.body) {
      fetchOptions.body = JSON.stringify(options.body);
    }

    const response = await globalThis.fetch(url, fetchOptions);

    if (!response.ok) {
      throw new Error(
        `Paymaster API error: ${response.status} ${response.statusText}`
      );
    }

    return response.json();
  }
}
