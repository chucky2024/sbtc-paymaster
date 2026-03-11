import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/server";

describe("API endpoints", () => {
  describe("GET /api/health", () => {
    it("returns healthy status", async () => {
      const res = await request(app).get("/api/health");

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body).toHaveProperty("version");
      expect(res.body).toHaveProperty("timestamp");
    });
  });

  describe("GET /api/ready", () => {
    it("returns ready", async () => {
      const res = await request(app).get("/api/ready");

      expect(res.status).toBe(200);
      expect(res.body.ready).toBe(true);
    });
  });

  describe("GET /api/estimate", () => {
    it("returns fee estimate with defaults", async () => {
      const res = await request(app).get("/api/estimate");

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("stxFee");
      expect(res.body).toHaveProperty("sbtcCost");
      expect(res.body).toHaveProperty("sbtcFormatted");
      expect(res.body.tier).toBe("medium");
      expect(res.body.txType).toBe("contract-call");
    });

    it("returns all tiers when requested", async () => {
      const res = await request(app).get("/api/estimate?all=true");

      expect(res.status).toBe(200);
      expect(res.body.estimates).toHaveProperty("low");
      expect(res.body.estimates).toHaveProperty("medium");
      expect(res.body.estimates).toHaveProperty("high");
    });

    it("rejects invalid txType", async () => {
      const res = await request(app).get("/api/estimate?txType=invalid");

      expect(res.status).toBe(400);
    });
  });

  describe("POST /api/sponsor", () => {
    it("sponsors a valid transaction", async () => {
      const res = await request(app)
        .post("/api/sponsor")
        .send({
          unsignedTx: "0x" + "a".repeat(64),
          senderAddress: "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body).toHaveProperty("txId");
      expect(res.body).toHaveProperty("receiptId");
    });

    it("rejects missing fields", async () => {
      const res = await request(app).post("/api/sponsor").send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it("rejects invalid address format", async () => {
      const res = await request(app).post("/api/sponsor").send({
        unsignedTx: "0xabc123",
        senderAddress: "invalid-address",
      });

      expect(res.status).toBe(400);
    });
  });

  describe("GET /api/stats", () => {
    it("returns paymaster statistics", async () => {
      const res = await request(app).get("/api/stats");

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("totalFeesCollected");
      expect(res.body).toHaveProperty("stxFloat");
      expect(res.body).toHaveProperty("totalFeesFormatted");
    });
  });

  describe("GET /api/history/:address", () => {
    it("returns history for valid address", async () => {
      const addr = "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR";
      const res = await request(app).get(`/api/history/${addr}`);

      expect(res.status).toBe(200);
      expect(res.body.address).toBe(addr);
      expect(Array.isArray(res.body.history)).toBe(true);
    });

    it("rejects invalid address", async () => {
      const res = await request(app).get("/api/history/invalid");

      expect(res.status).toBe(400);
    });
  });

  describe("404 handler", () => {
    it("returns 404 for unknown routes", async () => {
      const res = await request(app).get("/api/nonexistent");

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });
});
