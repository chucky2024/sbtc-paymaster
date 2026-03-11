#!/usr/bin/env node

/**
 * sBTC Paymaster — CLI Demo
 *
 * Demonstrates the full sponsorship flow:
 *   sbtc-paymaster demo         Run interactive sponsorship demo
 *   sbtc-paymaster estimate     Show fee estimates for all tiers
 *   sbtc-paymaster stats        Show paymaster stats
 *   sbtc-paymaster server       Start the relay server
 *   sbtc-paymaster --help       Show help
 */

import { SponsorshipEngine } from "./sponsor";
import { FeeEstimator } from "./fee-estimator";

const VERSION = "1.0.0";

const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
};

function printHelp(): void {
  console.log(`
${c.bold}${c.cyan}  sBTC Paymaster v${VERSION}${c.reset} — Gas Abstraction for Stacks

${c.bold}  USAGE:${c.reset}
    sbtc-paymaster demo            Run sponsorship flow demo
    sbtc-paymaster estimate        Show fee estimates for all tiers & TX types
    sbtc-paymaster stats           Show paymaster statistics
    sbtc-paymaster server          Start the relay server (port 3100)
    sbtc-paymaster --help          Show this help
    sbtc-paymaster --version       Show version

${c.bold}  HOW IT WORKS:${c.reset}
    1. User builds a Stacks transaction (contract-call, transfer, etc.)
    2. Instead of signing with STX for fees, user sends TX to Paymaster
    3. Paymaster estimates STX fee → converts to sBTC at market rate + 2% margin
    4. User pays sBTC to Paymaster smart contract
    5. Paymaster co-signs (sponsors) the TX, paying STX fee from its float
    6. Transaction is broadcast — user never needed STX

${c.bold}  SDK INTEGRATION:${c.reset}
    import { PaymasterSDK } from 'sbtc-paymaster';
    const pm = new PaymasterSDK('https://paymaster.example.com');
    const result = await pm.sponsorTransaction({
      unsignedTx: '0x...',
      senderAddress: 'SP...',
    });

${c.bold}  API ENDPOINTS:${c.reset}
    POST /api/sponsor        Submit TX for sponsorship
    GET  /api/estimate       Fee estimates
    GET  /api/stats          Paymaster stats
    GET  /api/history/:addr  User history
`);
}

function printEstimates(): void {
  const estimator = new FeeEstimator(5000, 200);
  const txTypes = ["token-transfer", "contract-call", "smart-contract"];

  console.log("");
  console.log(
    `${c.bold}${c.cyan}  sBTC Paymaster v${VERSION} — Fee Estimates${c.reset}`
  );
  console.log(
    `${c.dim}  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`
  );
  console.log(
    `  Exchange Rate: ${c.cyan}5,000 micro-STX/sat${c.reset}   Margin: ${c.yellow}2.00%${c.reset}`
  );
  console.log("");

  for (const txType of txTypes) {
    const tiers = estimator.estimateAllTiers(txType);

    console.log(`  ${c.bold}${txType}${c.reset}`);
    console.log(
      `${c.dim}  ──────────────────────────────────────────────────────────────────────────────${c.reset}`
    );

    for (const [tier, estimate] of Object.entries(tiers)) {
      const tierColor =
        tier === "low" ? c.green : tier === "medium" ? c.yellow : c.red;
      console.log(
        `    ${tierColor}${tier.toUpperCase().padEnd(8)}${c.reset} STX: ${c.bold}${FeeEstimator.formatStx(estimate.stxFee).padEnd(12)}${c.reset} sBTC: ${c.cyan}${c.bold}${FeeEstimator.formatSbtc(estimate.sbtcCost)}${c.reset}   ~${estimate.estimatedBlocks} block${estimate.estimatedBlocks > 1 ? "s" : ""}`
      );
    }
    console.log("");
  }
}

async function runDemo(): Promise<void> {
  const engine = new SponsorshipEngine({
    stxFloat: 100_000_000_000,
    exchangeRate: 5000,
    marginBps: 200,
  });

  console.log("");
  console.log(
    `${c.bold}${c.cyan}  sBTC Paymaster v${VERSION} — Sponsorship Demo${c.reset}`
  );
  console.log(
    `${c.dim}  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`
  );
  console.log("");

  // Step 1: Show initial stats
  console.log(`  ${c.bold}Step 1: Paymaster Status${c.reset}`);
  const stats = engine.getStats();
  console.log(
    `    STX Float:      ${c.green}${FeeEstimator.formatStx(stats.stxFloat)} STX${c.reset}`
  );
  console.log(
    `    Exchange Rate:  ${c.cyan}${stats.exchangeRate} micro-STX/sat${c.reset}`
  );
  console.log(
    `    TX Sponsored:   ${stats.totalSponsored}`
  );
  console.log("");

  // Step 2: Fee estimation
  console.log(`  ${c.bold}Step 2: User Requests Fee Estimate${c.reset}`);
  const estimate = engine.estimateFee("contract-call", "medium");
  console.log(
    `    TX Type:        contract-call`
  );
  console.log(
    `    STX Fee:        ${FeeEstimator.formatStx(estimate.stxFee)} STX`
  );
  console.log(
    `    sBTC Cost:      ${c.cyan}${c.bold}${FeeEstimator.formatSbtc(estimate.sbtcCost)} sBTC${c.reset} (includes 2% margin)`
  );
  console.log(
    `    Est. Confirm:   ~${estimate.estimatedBlocks} blocks`
  );
  console.log("");

  // Step 3: Simulate sponsorship requests
  console.log(`  ${c.bold}Step 3: Simulating Sponsorship Requests${c.reset}`);
  console.log(
    `${c.dim}  ──────────────────────────────────────────────────────────────${c.reset}`
  );

  const testUsers = [
    {
      address: "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
      name: "Alice",
    },
    {
      address: "SP3FBR2AGK5H9QBDH3EEN6DF8EK8JY7RX8QJ5SVTE",
      name: "Bob",
    },
    {
      address: "SP1HTBVD3JG9C05J7HBJTHGR0GGW7KXW28M5JS8QE",
      name: "Charlie",
    },
  ];

  for (const user of testUsers) {
    const result = await engine.sponsor({
      unsignedTx: "0x" + "a".repeat(64),
      senderAddress: user.address,
    });

    if (result.success) {
      console.log("");
      console.log(
        `  ${c.green}[OK]${c.reset} ${c.bold}${user.name}${c.reset} (${user.address.slice(0, 8)}...)`
      );
      console.log(
        `       TX:    ${result.txId?.slice(0, 18)}...`
      );
      console.log(
        `       Paid:  ${c.cyan}${FeeEstimator.formatSbtc(result.sbtcCharged!)} sBTC${c.reset}`
      );
      console.log(
        `       Got:   ${c.green}${FeeEstimator.formatStx(result.stxSponsored!)} STX${c.reset} fee sponsored`
      );
      console.log(
        `       Receipt #${result.receiptId}`
      );
    } else {
      console.log(
        `  ${c.red}[FAIL]${c.reset} ${user.name}: ${result.error}`
      );
    }
  }

  // Step 4: Final stats
  console.log("");
  console.log(
    `${c.dim}  ──────────────────────────────────────────────────────────────${c.reset}`
  );
  console.log(`  ${c.bold}Step 4: Updated Paymaster Stats${c.reset}`);
  const finalStats = engine.getStats();
  console.log(
    `    TX Sponsored:       ${c.bold}${finalStats.totalSponsored}${c.reset}`
  );
  console.log(
    `    sBTC Collected:     ${c.cyan}${FeeEstimator.formatSbtc(finalStats.totalFeesCollected)} sBTC${c.reset}`
  );
  console.log(
    `    STX Float Remaining: ${c.green}${FeeEstimator.formatStx(finalStats.stxFloat)} STX${c.reset}`
  );

  // Step 5: SDK example
  console.log("");
  console.log(
    `${c.dim}  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`
  );
  console.log(`  ${c.bold}dApp Integration (3 lines of code)${c.reset}`);
  console.log("");
  console.log(`  ${c.dim}import { PaymasterSDK } from 'sbtc-paymaster';${c.reset}`);
  console.log(`  ${c.dim}const pm = new PaymasterSDK('https://paymaster.example.com');${c.reset}`);
  console.log(`  ${c.dim}const result = await pm.sponsorTransaction({ unsignedTx, senderAddress });${c.reset}`);
  console.log("");
}

function printStats(): void {
  const engine = new SponsorshipEngine({
    stxFloat: 100_000_000_000,
    exchangeRate: 5000,
    marginBps: 200,
  });

  const stats = engine.getStats();

  console.log("");
  console.log(
    `${c.bold}${c.cyan}  sBTC Paymaster v${VERSION} — Statistics${c.reset}`
  );
  console.log(
    `${c.dim}  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${c.reset}`
  );
  console.log(
    `    Status:          ${c.green}${c.bold}ACTIVE${c.reset}`
  );
  console.log(
    `    STX Float:       ${c.green}${FeeEstimator.formatStx(stats.stxFloat)} STX${c.reset}`
  );
  console.log(
    `    Exchange Rate:   ${c.cyan}${stats.exchangeRate} micro-STX/sat${c.reset}`
  );
  console.log(
    `    Margin:          ${c.yellow}2.00%${c.reset}`
  );
  console.log(
    `    TX Sponsored:    ${stats.totalSponsored}`
  );
  console.log(
    `    sBTC Collected:  ${FeeEstimator.formatSbtc(stats.totalFeesCollected)} sBTC`
  );
  console.log("");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }

  if (args.includes("--version") || args.includes("-v")) {
    console.log(`sBTC Paymaster v${VERSION}`);
    process.exit(0);
  }

  if (args[0] === "estimate") {
    printEstimates();
    process.exit(0);
  }

  if (args[0] === "stats") {
    printStats();
    process.exit(0);
  }

  if (args[0] === "demo") {
    await runDemo();
    process.exit(0);
  }

  if (args[0] === "server") {
    const { startServer } = await import("./server");
    startServer();
    return;
  }

  console.error(`Error: Unknown command '${args[0]}'.`);
  console.error("Run 'sbtc-paymaster --help' for usage.");
  process.exit(1);
}

main().catch((err) => {
  console.error("Fatal error:", err.message);
  process.exit(1);
});
