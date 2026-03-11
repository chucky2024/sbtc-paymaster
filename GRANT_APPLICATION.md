# sBTC Paymaster — Grant Application (Getting Started Track)

> Stacks Endowment — Getting Started Program Track
> Funding Request: $10,000 in STX

---

## Project Name

**sBTC Paymaster** — Generalized Gas Abstraction Service for Stacks

---

## Problem Statement

Every Stacks transaction requires STX to pay fees — even when the user only holds sBTC. This creates a fundamental UX barrier:

- An sBTC holder who wants to swap on BitFlow must first acquire STX
- A user receiving sBTC for the first time can't do anything without buying STX first
- Institutional investors onboarding via Fireblocks/BitGo face an unnecessary extra step
- New users from sBTC multichain expansion (Solana, Sui) hit a wall when they bridge to Stacks

**This is a recognized ecosystem gap.** The Stacks community has [actively discussed](https://forum.stacks.org/t/enabling-sbtc-as-a-gas-asset-on-stacks/15823) enabling sBTC as a gas asset, and the consensus is clear: application-layer abstraction (not a protocol hard fork) is the right approach.

Sponsored transactions already exist on Stacks — Xverse uses them for NFT transfers, and sendstx.com uses them for sBTC sends. But these are **siloed implementations**. Each dApp builds its own sponsorship logic. There is no **shared infrastructure** that any dApp can plug into.

With 7,408 sBTC holders, $545M in sBTC TVL, and the ecosystem targeting $1B DeFi TVL, removing the STX fee barrier is critical infrastructure — not a nice-to-have.

---

## Solution

**sBTC Paymaster** is a generalized gas abstraction service that allows any Stacks dApp to offer sBTC fee payment via a simple API/SDK integration. Users pay fees in sBTC, the Paymaster handles the STX sponsorship behind the scenes.

### How It Works

```
User's dApp                    sBTC Paymaster                    Stacks Network
    │                               │                                  │
    │ 1. Build unsigned TX          │                                  │
    ├──────────────────────────────>│                                  │
    │                               │ 2. Estimate STX fee              │
    │                               │    Convert to sBTC (+ 2% margin) │
    │ 3. Show sBTC cost to user     │                                  │
    │<──────────────────────────────┤                                  │
    │                               │                                  │
    │ 4. User approves sBTC payment │                                  │
    ├──────────────────────────────>│                                  │
    │                               │ 5. Receive sBTC from user        │
    │                               │ 6. Co-sign TX as sponsor (STX)   │
    │                               ├─────────────────────────────────>│
    │                               │                                  │
    │                               │ 7. TX confirmed                  │
    │ 8. Return TX result           │<─────────────────────────────────┤
    │<──────────────────────────────┤                                  │
```

### Three Components

**1. Clarity Smart Contract** (`sbtc-paymaster.clar`)
- Receives sBTC payments via SIP-010 token standard
- Issues on-chain sponsorship receipts
- Exchange rate oracle updates
- Circuit breaker for emergency pausing
- Per-user rate limiting

**2. Relay Server** (Node.js/Express — production-hardened)
- REST API with security headers (helmet), CORS, and rate limiting
- Input validation with Zod schemas on all endpoints
- Structured JSON logging (pino) with request ID tracking
- API key–protected admin endpoints for pause/deposit/rate updates
- Graceful shutdown handling (SIGTERM/SIGINT)
- Docker-ready with health checks and readiness probes
- CI/CD pipeline (GitHub Actions) with automated testing
- Endpoints: `POST /api/sponsor`, `GET /api/estimate`, `GET /api/stats`, `GET /api/health`

**3. Client SDK** (npm package)
- 3 lines of code for dApp integration:
```typescript
import { PaymasterSDK } from 'sbtc-paymaster';
const pm = new PaymasterSDK('https://paymaster.example.com');
const result = await pm.sponsorTransaction({ unsignedTx, senderAddress });
```
- Fee estimation, sponsorship, history, health checks
- Full TypeScript types included

### Fee Model

| Transaction Type | STX Fee | sBTC Cost (incl. 2% margin) | Confirmation |
|------------------|---------|-----------------------------|--------------|
| Token Transfer   | ~0.054 STX | ~11 sats sBTC | ~2 blocks |
| Contract Call    | ~0.105 STX | ~21 sats sBTC | ~2 blocks |
| Smart Contract Deploy | ~0.600 STX | ~122 sats sBTC | ~2 blocks |

The 2% margin covers exchange rate fluctuations and sustains the service. Revenue from the margin funds ongoing STX float replenishment.

---

## Working Prototype

A production-hardened prototype is already built and fully tested:

### Smart Contract (Clarity)
- Fee collection with SIP-010 token standard integration
- On-chain sponsorship receipt tracking with receipt IDs
- Exchange rate oracle with admin-only updates
- Circuit breaker (pause/unpause) for emergency scenarios
- Per-user daily spending limits and rate limiting
- Admin controls for STX float management and sBTC withdrawals

### Relay Server (Express/Node.js — Production-Grade)
- **Security**: Helmet security headers, CORS, express-rate-limit, API key auth for admin routes
- **Validation**: Zod schemas on all request bodies and query parameters
- **Observability**: Pino structured JSON logging, per-request UUID tracking, request duration metrics
- **Reliability**: Graceful shutdown, health/readiness probes, error classes with structured responses
- **Testing**: 34 unit + integration tests (vitest), 100% pass rate
- **Deployment**: Multi-stage Dockerfile, CI/CD via GitHub Actions, `.env`-based config

### Client SDK (TypeScript)
- Full TypeScript types for all API methods
- Configurable timeout and base URL
- Error handling with structured error messages

### Test Suite
```
 Test Files  3 passed (3)
      Tests  34 passed (34)
```
- Fee estimator unit tests (10 tests): tier calculations, margin math, formatting
- Sponsorship engine unit tests (12 tests): sponsorship flow, limits, pause, admin ops
- API integration tests (12 tests): all endpoints, validation, error handling, 404s

### Demo Output

```
sBTC Paymaster v1.0.0 — Sponsorship Demo
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Step 1: Paymaster Status
  STX Float:      100000.000000 STX
  Exchange Rate:  5000 micro-STX/sat
  TX Sponsored:   0

Step 2: User Requests Fee Estimate
  TX Type:        contract-call
  STX Fee:        0.105000 STX
  sBTC Cost:      0.00002142 sBTC (includes 2% margin)
  Est. Confirm:   ~2 blocks

Step 3: Simulating Sponsorship Requests
──────────────────────────────────────────

[OK] Alice (SP2J6ZY4...)
     TX:    0x43bbf79fcbb368d7...
     Paid:  0.00002142 sBTC
     Got:   0.105000 STX fee sponsored
     Receipt #1

[OK] Bob (SP3FBR2A...)
     TX:    0x42f9821c17252b69...
     Paid:  0.00002142 sBTC
     Got:   0.105000 STX fee sponsored
     Receipt #2

[OK] Charlie (SP1HTBVD...)
     TX:    0x63191a1829015153...
     Paid:  0.00002142 sBTC
     Got:   0.105000 STX fee sponsored
     Receipt #3

──────────────────────────────────────────
Step 4: Updated Paymaster Stats
  TX Sponsored:       3
  sBTC Collected:     0.00006426 sBTC
  STX Float Remaining: 99999.685000 STX
```

GitHub repository: [To be published upon grant approval]

---

## Milestones

### Milestone 1 (Weeks 1-4): Testnet Deployment + Live Sponsorship
**Deliverable:** End-to-end sponsored transaction working on Stacks testnet

- Deploy Clarity smart contract to Stacks testnet
- Connect relay server to live Stacks node:
  - Real fee estimation from `/v2/fees/transaction`
  - Live exchange rate from BitFlow/ALEX DEX pools
  - Transaction co-signing with sponsor keys (Stacks.js)
  - Broadcasting via Stacks node RPC
- Implement real sBTC transfers (SIP-010 token standard)
- Deploy relay server with monitoring, structured logging, and health checks
- End-to-end testnet testing with real sponsored transactions

**Measurable targets:**
- Deployed testnet contract address (verifiable on explorer)
- Live relay server URL with working `/api/sponsor` endpoint
- Video of a real sponsored transaction on testnet
- 20+ successful test sponsorships on testnet

**Payment: 50% ($5,000 STX)**

### Milestone 2 (Weeks 5-8): SDK + Dashboard + Mainnet
**Deliverable:** Published npm SDK, admin dashboard, and mainnet deployment

- Publish `sbtc-paymaster` npm package with full TypeScript SDK
- React hooks library for wallet-connected dApps (`usePaymaster`, `useFeeEstimate`)
- Admin dashboard (Next.js):
  - Real-time sponsorship monitoring
  - STX float management (deposit/withdraw)
  - Revenue tracking (sBTC collected vs STX spent)
  - User analytics and rate limit management
- Mainnet deployment of smart contract and relay server
- Documentation site with API reference and step-by-step integration guides

**Measurable targets:**
- `npm install sbtc-paymaster` works with full TypeScript types
- Admin dashboard live with real-time stats
- Mainnet contract address (verifiable on explorer)
- Documentation site live with integration tutorials

### Milestone 3 (Weeks 9-12): dApp Integrations + Ecosystem Adoption
**Deliverable:** Live dApp integrations and measurable ecosystem adoption

- Integrate with 2-3 live Stacks dApps as proof-of-adoption (outreach to BitFlow, Zest, StackingDAO, Granite)
- Gasless onboarding campaign: first 100 transactions free for new sBTC users
- Auto-replenishment module: sell collected sBTC for STX on DEX to maintain float
- Performance optimization and load testing under sustained traffic
- Community outreach: tutorial blog post, Stacks forum announcement, developer workshop

**Measurable targets:**
- 2+ live Stacks dApps using the Paymaster
- 100+ sponsored transactions on mainnet
- npm package with 50+ weekly downloads
- At least 1 community tutorial or blog post published
- Self-sustaining float replenishment demonstrated

**Payment: 50% ($5,000 STX)**

### Post-Grant Roadmap
- Multi-token support: pay fees in any SIP-010 token (not just sBTC)
- Wallet plugin: integrate directly into Hiro/Xverse wallets as a native option
- Analytics API for ecosystem-wide fee tracking
- DAO governance: transition Paymaster operation to community multisig

---

## Budget Breakdown ($10,000)

The $10,000 ask is justified by the scope of deliverables and the fact that a significant portion ($2,000) goes directly to ecosystem liquidity as STX float — this is working capital that immediately enables real transactions, not just development cost.

| Category | Amount | % | Details |
|----------|--------|---|---------|
| Development | $4,500 | 45% | Smart contract deployment, relay server, SDK, React hooks, admin dashboard, Stacks.js integration, auto-replenishment module |
| STX Float Seed | $2,000 | 20% | Initial STX liquidity for sponsoring real transactions — this is ecosystem liquidity, not overhead |
| Infrastructure | $1,500 | 15% | 12 months server hosting, monitoring, Stacks node RPC, domain, SSL |
| Security Review | $1,000 | 10% | Clarity contract audit, relay server penetration testing, dependency review |
| Documentation & Outreach | $1,000 | 10% | SDK docs site, integration guides, tutorial blog post, developer workshop |
| **Total** | **$10,000** | **100%** | |

**Why $10,000 and not $5,000:** The average Getting Started grant funds a prototype. This project already has a production-hardened prototype with 34 passing tests, CI/CD, Docker, and security middleware. The grant funding goes toward the last mile: live blockchain integration, real dApp adoption, and the STX float that makes the service actually work. Without the $2,000 STX float, the Paymaster has no liquidity to sponsor transactions — it would be software with no fuel. The additional $3,000 over minimum funds the admin dashboard, React hooks, auto-replenishment, and the dApp integration outreach that turns infrastructure into adopted ecosystem tooling.

---

## Why sBTC Paymaster Matters for the Stacks Ecosystem

### 1. Solves a Stated Ecosystem Gap
- The Stacks community [explicitly identified](https://forum.stacks.org/t/enabling-sbtc-as-a-gas-asset-on-stacks/15823) sBTC fee payment as a needed feature
- Community consensus: application-layer abstraction is the right approach
- This project delivers exactly what the community asked for

### 2. Removes the #1 sBTC Onboarding Barrier
- New sBTC holders can immediately use dApps without acquiring STX
- Institutional investors (Fireblocks, BitGo) don't need a separate STX procurement step
- Users bridging from sBTC multichain (Solana, Sui) can transact immediately on Stacks

### 3. Every dApp Benefits (Composable Infrastructure)
- Any Stacks dApp can integrate with 3 lines of SDK code
- Reduces user drop-off at the "you need STX for fees" step
- Shared infrastructure means no dApp needs to build its own sponsorship logic
- Composable: future projects can build on the Paymaster SDK

### 4. Sustainable Revenue Model
- The 2% fee margin makes this self-sustaining
- Collected sBTC can be sold for STX to replenish the float
- As transaction volume grows, the service becomes profitable without ongoing grants

### 5. Stacks-Native Design
- Built on Stacks' **native sponsored transaction** feature (not a hack)
- Smart contract uses **Clarity** for full verifiability and decidability
- Integrates with **sBTC via SIP-010** token standard
- Benefits from Stacks' **Bitcoin security through Proof of Transfer**
- Exchange rate sourced from Stacks-native DEXs (BitFlow, ALEX)

---

## Ecosystem Alignment

| Stacks Priority | How sBTC Paymaster Supports It |
|-----------------|-------------------------------|
| sBTC adoption | Removes the STX fee barrier for sBTC-only users |
| $1B DeFi TVL | Reduces friction → more users → more TVL |
| Institutional access | Clean UX for Fireblocks/BitGo clients |
| Multichain expansion | Users bridging sBTC can transact immediately |
| Developer experience | 3-line SDK integration for any dApp |
| Bitcoin Staking with Stacks | sBTC stakers can interact without holding STX |

---

## Technical Differentiators

### vs. Xverse's Sponsored Transactions
Xverse sponsors specific actions (NFT transfers, ALEX swaps) within their wallet. sBTC Paymaster is **protocol-agnostic** — any dApp, any transaction type, any wallet.

### vs. sendstx.com
sendstx.com sponsors sBTC sends specifically. sBTC Paymaster sponsors **any transaction type** (contract calls, token transfers, contract deployments) via a generalized API.

### vs. Protocol-Level sBTC Gas (Hard Fork)
A hard fork to enable sBTC gas payment faces community resistance (miner incentives, fee market complexity). sBTC Paymaster achieves the same UX **without protocol changes** using existing sponsored transaction infrastructure.

### vs. ERC-4337 Paymasters (Ethereum)
Same concept as Ethereum account abstraction paymasters (Pimlico, Stackup, Alchemy), but purpose-built for Stacks/sBTC. Brings a proven model to the Bitcoin L2 ecosystem.

---

## Team

OKEKE CHUKWUEBUKA FAVOUR
- Full-stack developer with experience in TypeScript, Node.js, and smart contract development
- [GitHub / portfolio links]
- New to the Stacks ecosystem — this project is my entry point, built from genuine conviction that sBTC fee abstraction is a missing piece of infrastructure. The production-quality prototype (34 tests, CI/CD, Docker, security middleware) demonstrates my ability to ship, not just talk.

---

## Links

- Prototype Repository: [To be published]
- npm Package: [To be published as `sbtc-paymaster`]
- Related Resources:
  - Stacks Sponsored Transactions: https://docs.stacks.co/concepts/sbtc/auxiliary-features/fee-sponsorship
  - Community Discussion: https://forum.stacks.org/t/enabling-sbtc-as-a-gas-asset-on-stacks/15823
  - sendstx.com (prior art): https://sendstx.com
  - Stacks Fee Estimation: https://docs.stacks.co/stacks-101/transactions#fees
