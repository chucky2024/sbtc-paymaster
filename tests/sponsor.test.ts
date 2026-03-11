import { describe, it, expect, beforeEach } from "vitest";
import { SponsorshipEngine } from "../src/sponsor";

describe("SponsorshipEngine", () => {
  let engine: SponsorshipEngine;

  beforeEach(() => {
    engine = new SponsorshipEngine({
      stxFloat: 100_000_000_000,
      exchangeRate: 5000,
      marginBps: 200,
    });
  });

  describe("sponsor", () => {
    const validRequest = {
      unsignedTx: "0x" + "a".repeat(64),
      senderAddress: "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
    };

    it("sponsors a valid request", async () => {
      const result = await engine.sponsor(validRequest);

      expect(result.success).toBe(true);
      expect(result.txId).toMatch(/^0x[0-9a-f]{64}$/);
      expect(result.sbtcCharged).toBeGreaterThan(0);
      expect(result.stxSponsored).toBeGreaterThan(0);
      expect(result.receiptId).toBe(1);
    });

    it("deducts from STX float after sponsorship", async () => {
      const statsBefore = engine.getStats();
      await engine.sponsor(validRequest);
      const statsAfter = engine.getStats();

      expect(statsAfter.stxFloat).toBeLessThan(statsBefore.stxFloat);
      expect(statsAfter.totalFeesCollected).toBeGreaterThan(0);
      expect(statsAfter.totalSponsored).toBe(1);
    });

    it("rejects when paused", async () => {
      engine.setPaused(true);
      const result = await engine.sponsor(validRequest);

      expect(result.success).toBe(false);
      expect(result.error).toContain("paused");
    });

    it("rejects when max sBTC fee exceeded", async () => {
      const result = await engine.sponsor({
        ...validRequest,
        maxSbtcFee: 1, // 1 satoshi — way too low
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("exceeds your max");
    });

    it("rejects when STX float insufficient", async () => {
      const poorEngine = new SponsorshipEngine({
        stxFloat: 1, // 1 micro-STX
        exchangeRate: 5000,
        marginBps: 200,
      });

      const result = await poorEngine.sponsor(validRequest);
      expect(result.success).toBe(false);
      expect(result.error).toContain("insufficient");
    });

    it("tracks multiple sponsorships", async () => {
      await engine.sponsor(validRequest);
      await engine.sponsor(validRequest);
      await engine.sponsor(validRequest);

      const stats = engine.getStats();
      expect(stats.totalSponsored).toBe(3);
    });
  });

  describe("getUserHistory", () => {
    it("returns empty for unknown address", () => {
      const history = engine.getUserHistory(
        "SP1HTBVD3JG9C05J7HBJTHGR0GGW7KXW28M5JS8QE",
      );
      expect(history).toEqual([]);
    });

    it("returns records for a sponsored address", async () => {
      const addr = "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR";
      await engine.sponsor({
        unsignedTx: "0x" + "a".repeat(64),
        senderAddress: addr,
      });

      const history = engine.getUserHistory(addr);
      expect(history).toHaveLength(1);
      expect(history[0].senderAddress).toBe(addr);
    });
  });

  describe("estimateFee", () => {
    it("returns estimates for different tiers", () => {
      const low = engine.estimateFee("contract-call", "low");
      const high = engine.estimateFee("contract-call", "high");

      expect(low.stxFee).toBeLessThan(high.stxFee);
    });
  });

  describe("admin operations", () => {
    it("pauses and unpauses", async () => {
      engine.setPaused(true);
      expect(engine.getStats().paused).toBe(true);

      engine.setPaused(false);
      expect(engine.getStats().paused).toBe(false);
    });

    it("deposits STX to float", () => {
      const before = engine.getStats().stxFloat;
      engine.depositStx(1_000_000);
      expect(engine.getStats().stxFloat).toBe(before + 1_000_000);
    });

    it("updates exchange rate", () => {
      engine.updateExchangeRate(10000);
      expect(engine.getStats().exchangeRate).toBe(10000);
    });
  });
});
