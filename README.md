# sBTC Paymaster

**Generalized gas abstraction service for Stacks — pay transaction fees in sBTC instead of STX.**

Every Stacks transaction requires STX for gas fees, even when users only hold sBTC. sBTC Paymaster removes this barrier by letting any dApp offer sBTC fee payment through a simple API. Users pay in sBTC, the Paymaster sponsors their transaction with STX behind the scenes.

---

## Table of Contents

- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Quick Start](#quick-start)
- [SDK Integration](#sdk-integration)
- [API Reference](#api-reference)
- [Smart Contract](#smart-contract)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Fee Model](#fee-model)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [License](#license)

---

## How It Works

```
User's dApp                    sBTC Paymaster                    Stacks Network
    |                               |                                  |
    | 1. Build unsigned TX          |                                  |
    |------------------------------>|                                  |
    |                               | 2. Estimate STX fee              |
    |                               |    Convert to sBTC (+ 2% margin) |
    | 3. Show sBTC cost to user     |                                  |
    |<------------------------------|                                  |
    |                               |                                  |
    | 4. User approves sBTC payment |                                  |
    |------------------------------>|                                  |
    |                               | 5. Receive sBTC from user        |
    |                               | 6. Co-sign TX as sponsor (STX)   |
    |                               |--------------------------------->|
    |                               |                                  |
    |                               | 7. TX confirmed                  |
    | 8. Return TX result           |<---------------------------------|
    |<------------------------------|                                  |
```

1. The user builds a Stacks transaction (contract call, transfer, etc.)
2. Instead of signing with STX for fees, the dApp sends the unsigned TX to the Paymaster relay
3. The Paymaster estimates the STX fee, converts it to sBTC at market rate + 2% margin
4. The user pays sBTC to the Paymaster smart contract
5. The Paymaster co-signs (sponsors) the transaction, paying the STX fee from its float
6. The transaction is broadcast — the user never needed STX

---

## Architecture

The system has three components:

### 1. Clarity Smart Contract (`contracts/sbtc-paymaster.clar`)

On-chain component deployed to Stacks that:

- Receives sBTC payments from users via SIP-010 token standard
- Issues sponsorship receipts on-chain with unique receipt IDs
- Manages the sBTC/STX exchange rate via admin-controlled oracle updates
- Enforces per-user daily spending limits for abuse prevention
- Includes a circuit breaker (pause/unpause) for emergency scenarios
- Provides admin functions for STX float management and sBTC withdrawals

### 2. Relay Server (`src/server.ts`)

Production-hardened Express.js REST API that:

- Accepts unsigned transactions from dApps and processes sponsorships
- Estimates fees dynamically using Stacks mempool data
- Co-signs transactions as the fee sponsor using Stacks.js
- Includes security headers (Helmet), CORS, and request rate limiting
- Validates all inputs with Zod schemas
- Logs structured JSON via Pino with per-request UUID tracking
- Protects admin endpoints with API key authentication
- Handles graceful shutdown on SIGTERM/SIGINT
- Exposes health and readiness probes for orchestration

### 3. Client SDK (`src/sdk.ts`)

TypeScript SDK for dApp developers:

- 3 lines of code for integration
- Fee estimation, sponsorship, stats, and history methods
- Full TypeScript type definitions
- Configurable timeout and base URL
- Structured error handling

---

## Quick Start

### Prerequisites

- Node.js >= 18
- npm

### Install dependencies

```bash
npm install
```

### Run the demo

```bash
npm run demo
```

This runs a simulated sponsorship flow with 3 test users, showing fee estimation, sponsorship, and receipt tracking.

### Start the relay server

```bash
# Development (with ts-node)
npm run dev

# Production (build first)
npm run build
npm start
```

The server starts on port `3100` by default. Verify with:

```bash
curl http://localhost:3100/api/health
```

### Run the CLI

```bash
npx ts-node src/index.ts --help
npx ts-node src/index.ts demo        # Run sponsorship demo
npx ts-node src/index.ts estimate    # Show fee estimates
npx ts-node src/index.ts stats       # Show paymaster stats
npx ts-node src/index.ts server      # Start relay server
```

---

## SDK Integration

Install the SDK in your dApp:

```bash
npm install sbtc-paymaster
```

### Basic usage (3 lines)

```typescript
import { PaymasterSDK } from "sbtc-paymaster";

const pm = new PaymasterSDK("https://paymaster.example.com");
const result = await pm.sponsorTransaction({
  unsignedTx: "0x...",
  senderAddress: "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
});
```

### Fee estimation

```typescript
// Single tier
const estimate = await pm.estimateFee("contract-call", "medium");
console.log(`Cost: ${estimate.sbtcFormatted} sBTC`);
console.log(`STX fee: ${estimate.stxFormatted} STX`);
console.log(`Confirmation: ~${estimate.estimatedBlocks} blocks`);

// All tiers at once
const tiers = await pm.estimateAllTiers("contract-call");
console.log("Low:", tiers.low.sbtcCost, "sats");
console.log("Medium:", tiers.medium.sbtcCost, "sats");
console.log("High:", tiers.high.sbtcCost, "sats");
```

### Sponsorship with max fee protection

```typescript
const result = await pm.sponsorTransaction({
  unsignedTx: "0x...",
  senderAddress: "SP...",
  maxSbtcFee: 5000, // Won't proceed if sBTC cost exceeds 5000 sats
});

if (result.success) {
  console.log(`TX: ${result.txId}`);
  console.log(`Charged: ${result.sbtcCharged} sats`);
  console.log(`Receipt: #${result.receiptId}`);
} else {
  console.error(`Failed: ${result.error}`);
}
```

### Paymaster stats and history

```typescript
// Check paymaster status
const stats = await pm.getStats();
console.log(`Float: ${stats.stxFloatFormatted} STX`);
console.log(`Sponsored: ${stats.totalSponsored} transactions`);

// User history
const history = await pm.getUserHistory("SP...");
console.log(`${history.totalSponsorships} sponsorships`);

// Health check
const health = await pm.healthCheck();
console.log(health.status); // "ok" or "degraded"
```

---

## API Reference

All endpoints return JSON. Error responses follow the format:

```json
{
  "success": false,
  "error": { "code": "VALIDATION_ERROR", "message": "..." }
}
```

### `POST /api/sponsor`

Submit a transaction for sBTC-paid sponsorship.

**Request body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `unsignedTx` | string | Yes | Raw unsigned transaction hex (`0x...`) |
| `senderAddress` | string | Yes | User's Stacks address (`SP...` or `ST...`) |
| `maxSbtcFee` | number | No | Max sBTC fee in satoshis the user will accept |

**Response (success):**

```json
{
  "success": true,
  "txId": "0x43bbf79fcbb368d7...",
  "sbtcCharged": 2142,
  "stxSponsored": 105000,
  "receiptId": 1
}
```

**Response (failure):**

```json
{
  "success": false,
  "error": "sBTC cost (0.00002142) exceeds your max (0.00000050)"
}
```

### `GET /api/estimate`

Get fee estimates for a transaction type.

**Query parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `txType` | `token-transfer` \| `contract-call` \| `smart-contract` | `contract-call` | Transaction type |
| `tier` | `low` \| `medium` \| `high` | `medium` | Fee urgency tier |
| `all` | `true` \| `false` | `false` | Return all tiers at once |

**Response (single tier):**

```json
{
  "txType": "contract-call",
  "stxFee": 105000,
  "sbtcCost": 2142,
  "marginBps": 200,
  "exchangeRate": 5000,
  "tier": "medium",
  "estimatedBlocks": 2,
  "sbtcFormatted": "0.00002142",
  "stxFormatted": "0.105000"
}
```

### `GET /api/stats`

Get paymaster statistics.

**Response:**

```json
{
  "totalFeesCollected": 6426,
  "totalSponsored": 3,
  "exchangeRate": 5000,
  "stxFloat": 99999685000,
  "paused": false,
  "recentSponsorships": [...],
  "totalFeesFormatted": "0.00006426",
  "stxFloatFormatted": "99999.685000"
}
```

### `GET /api/history/:address`

Get sponsorship history for a Stacks address.

**Response:**

```json
{
  "address": "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
  "totalSponsorships": 2,
  "history": [
    {
      "id": 1,
      "senderAddress": "SP2J6ZY48GV1EZ5V2V5RB9MP66SW86PYKKQ9H6DPR",
      "sbtcPaid": 2142,
      "stxSponsored": 105000,
      "txId": "0x43bbf79fcbb368d7...",
      "timestamp": "2026-03-09T08:20:00.000Z",
      "status": "confirmed",
      "sbtcFormatted": "0.00002142",
      "stxFormatted": "0.105000"
    }
  ]
}
```

### `GET /api/health`

Health check endpoint. Returns `200` when healthy, `503` when degraded (paused or no float).

```json
{
  "status": "ok",
  "version": "1.0.0",
  "paused": false,
  "stxFloatAvailable": true,
  "timestamp": "2026-03-09T08:20:00.000Z"
}
```

### `GET /api/ready`

Readiness probe for Kubernetes / load balancers.

```json
{ "ready": true }
```

### Admin Endpoints

These require the `X-API-Key` header (or `Authorization: Bearer <key>`) matching the `API_KEY` environment variable.

| Endpoint | Method | Body | Description |
|----------|--------|------|-------------|
| `/api/admin/pause` | POST | `{ "paused": true }` | Pause or unpause the paymaster |
| `/api/admin/exchange-rate` | POST | `{ "rate": 6000 }` | Update sBTC/STX exchange rate |
| `/api/admin/deposit` | POST | `{ "amount": 1000000 }` | Deposit STX to the float (micro-STX) |

---

## Smart Contract

The Clarity contract is at [`contracts/sbtc-paymaster.clar`](contracts/sbtc-paymaster.clar).

### Key features

| Feature | Description |
|---------|-------------|
| **Fee collection** | Accepts sBTC payments via SIP-010 `transfer` |
| **Receipt tracking** | Each sponsorship generates an on-chain receipt with ID, amount, timestamp |
| **Exchange rate oracle** | Admin-controlled sBTC/STX rate (micro-STX per satoshi) |
| **Circuit breaker** | `set-paused` function to halt all operations in emergencies |
| **Rate limiting** | Per-user daily spending caps tracked on-chain |
| **Admin controls** | Owner-only functions for deposits, withdrawals, rate updates |

### Read-only functions

```clarity
(get-exchange-rate)                    ;; Returns current sBTC/STX rate
(estimate-sbtc-fee (stx-fee uint))     ;; Calculate sBTC cost for a given STX fee
(get-stats)                            ;; Returns total fees, sponsored count, float balance
(get-user-spend (user principal))      ;; Returns daily spend record for a user
```

### Public functions

```clarity
(pay-fee (sbtc-amount uint) (memo (optional (buff 34))))  ;; Pay sBTC fee for sponsorship
```

### Admin functions (owner only)

```clarity
(set-exchange-rate (new-rate uint))                       ;; Update exchange rate
(deposit-stx (amount uint))                               ;; Add STX to float
(withdraw-sbtc (amount uint) (recipient principal))       ;; Withdraw collected sBTC
(withdraw-stx (amount uint) (recipient principal))        ;; Withdraw STX from float
(set-paused (is-paused bool))                             ;; Toggle circuit breaker
```

---

## Configuration

All settings are loaded from environment variables. Copy `.env.example` to `.env` to get started:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3100` | Server port |
| `NODE_ENV` | `development` | Environment (`development`, `production`, `test`) |
| `LOG_LEVEL` | `info` | Log level (`debug`, `info`, `warn`, `error`) |
| `STACKS_NETWORK` | `testnet` | Stacks network (`mainnet`, `testnet`) |
| `CONTRACT_ADDRESS` | `ST1PQ...sbtc-paymaster` | Deployed contract address |
| `STX_FLOAT` | `100000000000` | Initial STX float in micro-STX (100K STX) |
| `EXCHANGE_RATE` | `5000` | sBTC/STX rate in micro-STX per satoshi |
| `MARGIN_BPS` | `200` | Fee margin in basis points (200 = 2%) |
| `DAILY_USER_LIMIT` | `10000000000` | Per-user daily limit in micro-STX (10K STX) |
| `MAX_SPONSOR_AMOUNT` | `1000000000` | Max single sponsorship in micro-STX (1K STX) |
| `RATE_LIMIT_MAX` | `100` | Max API requests per window |
| `RATE_LIMIT_WINDOW_MS` | `900000` | Rate limit window in ms (15 min) |
| `API_KEY` | _(empty)_ | API key for admin endpoints (required in production) |
| `CORS_ORIGINS` | `*` | Allowed CORS origins (comma-separated) |

---

## Testing

The project uses [Vitest](https://vitest.dev/) with 34 tests across 3 test suites.

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# With coverage
npm run test:coverage
```

### Test suites

| Suite | Tests | Covers |
|-------|-------|--------|
| `tests/fee-estimator.test.ts` | 10 | Tier calculations, margin math, exchange rate updates, formatting |
| `tests/sponsor.test.ts` | 12 | Sponsorship flow, float deduction, limits, pause, admin ops |
| `tests/server.test.ts` | 12 | All API endpoints, input validation, error handling, 404s |

### Type checking

```bash
npm run lint    # tsc --noEmit
```

---

## Deployment

### Docker

```bash
# Build
npm run docker:build
# or
docker build -t sbtc-paymaster .

# Run
docker run -p 3100:3100 \
  -e NODE_ENV=production \
  -e API_KEY=your-secret-key \
  -e STACKS_NETWORK=mainnet \
  sbtc-paymaster
```

The Dockerfile uses a multi-stage build, runs as non-root (`node` user), includes a built-in health check, and uses `dumb-init` for proper signal handling.

### CI/CD

GitHub Actions workflow at [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and PR to `main`:

1. **Build & Test** — TypeScript compilation and Vitest across Node 18 and 20
2. **Docker** — Builds the image and smoke-tests the container health endpoint

### Manual deployment

```bash
npm run build           # Compile TypeScript to dist/
NODE_ENV=production \
API_KEY=your-key \
node dist/server.js     # Start production server
```

---

## Fee Model

The Paymaster charges a 2% margin on top of the base sBTC-equivalent fee. This margin covers exchange rate fluctuations and funds ongoing STX float replenishment.

### Fee calculation

```
STX Fee     = BASE_FEE_RATE * TX_SIZE * TIER_MULTIPLIER
Base sBTC   = ceil((STX Fee * 1e8) / EXCHANGE_RATE)
Margin      = ceil((Base sBTC * MARGIN_BPS) / 10000)
sBTC Cost   = Base sBTC + Margin
```

### Fee tiers

| Tier | Multiplier | Est. Confirmation | Use case |
|------|-----------|-------------------|----------|
| Low | 1.0x | ~6 blocks | Not time-sensitive |
| Medium | 1.5x | ~2 blocks | Normal transactions |
| High | 2.5x | ~1 block | Urgent / time-sensitive |

### Example fees (contract call, medium tier)

| Component | Value |
|-----------|-------|
| STX fee | 0.105000 STX |
| Base sBTC | 2,100 sats |
| 2% margin | 42 sats |
| **Total sBTC cost** | **2,142 sats (0.00002142 sBTC)** |

---

## Project Structure

```
sbtc-paymaster/
├── contracts/
│   └── sbtc-paymaster.clar      # Clarity smart contract
├── src/
│   ├── config.ts                 # Environment-based configuration
│   ├── errors.ts                 # Custom error classes (AppError, ValidationError, etc.)
│   ├── fee-estimator.ts          # Fee estimation engine with tier-based pricing
│   ├── index.ts                  # CLI entry point (demo, estimate, stats, server)
│   ├── logger.ts                 # Structured logging (pino)
│   ├── middleware.ts             # Express middleware (request ID, validation, auth, errors)
│   ├── schemas.ts                # Zod validation schemas for all endpoints
│   ├── sdk.ts                    # Client SDK (PaymasterSDK class)
│   ├── server.ts                 # Express relay server with all API routes
│   ├── sponsor.ts                # Sponsorship engine (core business logic)
│   └── types.ts                  # Shared TypeScript interfaces
├── tests/
│   ├── fee-estimator.test.ts     # Fee estimator unit tests (10)
│   ├── sponsor.test.ts           # Sponsorship engine unit tests (12)
│   └── server.test.ts            # API integration tests (12)
├── .github/
│   └── workflows/
│       └── ci.yml                # GitHub Actions CI/CD pipeline
├── .env.example                  # Environment variable template
├── .dockerignore
├── .gitignore
├── Dockerfile                    # Multi-stage production Docker build
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## Security

The relay server includes production security measures:

- **Helmet** — Sets security HTTP headers (XSS protection, clickjacking prevention, MIME sniffing)
- **CORS** — Configurable allowed origins
- **Rate limiting** — 100 requests per 15-minute window (configurable)
- **Input validation** — Zod schemas on all request bodies and query parameters
- **API key auth** — Admin endpoints require `X-API-Key` header
- **Request size limit** — 10kb max body size
- **Request IDs** — UUID per request for tracing (forwarded via `X-Request-ID`)
- **Structured errors** — No stack traces leaked in production
- **Graceful shutdown** — Drains connections on SIGTERM/SIGINT

The Clarity smart contract includes:

- **Circuit breaker** — `set-paused` halts all operations
- **Owner-only admin** — Withdrawals and config changes restricted to contract owner
- **Rate limiting** — Per-user daily spending caps
- **Minimum payment** — Rejects dust payments below 0.001 sBTC

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Make your changes
4. Run tests (`npm test`) and type checking (`npm run lint`)
5. Commit and push
6. Open a pull request

---

## License

MIT

P.S.: This repository contains a prototype implementation written in Clarity with TypeScript tests. Deployment and full Clarinet configuration will be completed if the grant is approved.