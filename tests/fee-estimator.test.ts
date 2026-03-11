import { describe, it, expect } from "vitest";
import { FeeEstimator } from "../src/fee-estimator";

describe("FeeEstimator", () => {
  const estimator = new FeeEstimator(5000, 200);

  describe("estimate", () => {
    it("returns correct structure for contract-call medium tier", () => {
      const est = estimator.estimate("contract-call", "medium");

      expect(est).toMatchObject({
        tier: "medium",
        marginBps: 200,
        exchangeRate: 5000,
        estimatedBlocks: 2,
      });
      expect(est.stxFee).toBeGreaterThan(0);
      expect(est.sbtcCost).toBeGreaterThan(0);
    });

    it("low tier has lower fees than high tier", () => {
      const low = estimator.estimate("contract-call", "low");
      const high = estimator.estimate("contract-call", "high");

      expect(low.stxFee).toBeLessThan(high.stxFee);
      expect(low.sbtcCost).toBeLessThan(high.sbtcCost);
    });

    it("smart-contract costs more than token-transfer", () => {
      const transfer = estimator.estimate("token-transfer", "medium");
      const deploy = estimator.estimate("smart-contract", "medium");

      expect(deploy.stxFee).toBeGreaterThan(transfer.stxFee);
    });

    it("uses default size for unknown tx types", () => {
      const est = estimator.estimate("unknown-type", "medium");
      expect(est.stxFee).toBeGreaterThan(0);
    });

    it("applies 2% margin correctly", () => {
      const est = estimator.estimate("contract-call", "medium");
      // margin = ceil(baseSbtc * 200 / 10000) = 2% of base
      // sbtcCost = baseSbtc + margin, so sbtcCost > baseSbtc
      const baseSbtc = Math.ceil((est.stxFee * 1e8) / 5000);
      const margin = Math.ceil((baseSbtc * 200) / 10000);
      expect(est.sbtcCost).toBe(baseSbtc + margin);
    });
  });

  describe("estimateAllTiers", () => {
    it("returns all three tiers", () => {
      const tiers = estimator.estimateAllTiers("contract-call");

      expect(tiers).toHaveProperty("low");
      expect(tiers).toHaveProperty("medium");
      expect(tiers).toHaveProperty("high");
      expect(tiers.low.tier).toBe("low");
      expect(tiers.medium.tier).toBe("medium");
      expect(tiers.high.tier).toBe("high");
    });
  });

  describe("updateExchangeRate", () => {
    it("updates the rate and affects estimates", () => {
      const est1 = estimator.estimate("contract-call", "medium");
      estimator.updateExchangeRate(10000); // double the rate
      const est2 = estimator.estimate("contract-call", "medium");

      // Higher exchange rate = lower sBTC cost (STX is worth more per sat)
      expect(est2.sbtcCost).toBeLessThan(est1.sbtcCost);
      // STX fee stays the same
      expect(est2.stxFee).toBe(est1.stxFee);

      // Reset
      estimator.updateExchangeRate(5000);
    });

    it("rejects non-positive rates", () => {
      expect(() => estimator.updateExchangeRate(0)).toThrow();
      expect(() => estimator.updateExchangeRate(-1)).toThrow();
    });
  });

  describe("formatters", () => {
    it("formats satoshis to sBTC", () => {
      expect(FeeEstimator.formatSbtc(100_000_000)).toBe("1.00000000");
      expect(FeeEstimator.formatSbtc(0)).toBe("0.00000000");
    });

    it("formats micro-STX to STX", () => {
      expect(FeeEstimator.formatStx(1_000_000)).toBe("1.000000");
      expect(FeeEstimator.formatStx(0)).toBe("0.000000");
    });
  });
});
