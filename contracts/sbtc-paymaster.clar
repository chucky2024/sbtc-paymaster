;; sBTC Paymaster — Gas Abstraction Smart Contract
;;
;; Allows users to pay Stacks transaction fees in sBTC instead of STX.
;; The Paymaster holds an STX float and sponsors transactions on behalf
;; of users, receiving sBTC as payment at a dynamic exchange rate.
;;
;; Flow:
;; 1. User submits unsigned transaction to Paymaster relay
;; 2. Paymaster estimates STX fee + calculates sBTC equivalent + margin
;; 3. User sends sBTC to Paymaster contract via this pay-fee function
;; 4. Paymaster co-signs (sponsors) the transaction with STX
;; 5. Transaction is broadcast with Paymaster as fee payer

;; ============================================================
;; Constants
;; ============================================================

(define-constant CONTRACT-OWNER tx-sender)
(define-constant ERR-NOT-AUTHORIZED (err u401))
(define-constant ERR-INSUFFICIENT-BALANCE (err u402))
(define-constant ERR-INVALID-AMOUNT (err u403))
(define-constant ERR-PAUSED (err u404))
(define-constant ERR-RATE-LIMIT (err u405))
(define-constant ERR-BELOW-MINIMUM (err u406))

;; Margin on top of fee (basis points, 100 = 1%)
(define-constant FEE-MARGIN-BPS u200)
;; Minimum sBTC payment accepted
(define-constant MIN-SBTC-PAYMENT u100000)  ;; 0.001 sBTC (in sats)

;; ============================================================
;; Data Variables
;; ============================================================

;; sBTC/STX exchange rate (in micro-STX per satoshi)
;; Updated by the relay oracle based on DEX prices
(define-data-var exchange-rate uint u5000)

;; Total fees collected in sBTC (sats)
(define-data-var total-fees-collected uint u0)

;; Total transactions sponsored
(define-data-var total-sponsored uint u0)

;; Circuit breaker
(define-data-var paused bool false)

;; ============================================================
;; Data Maps
;; ============================================================

;; Track per-user spending for rate limiting
(define-map user-daily-spend
  { user: principal }
  { amount: uint, last-reset: uint }
)

;; Sponsorship receipts
(define-map sponsorship-receipts
  { tx-id: uint }
  {
    user: principal,
    sbtc-paid: uint,
    stx-sponsored: uint,
    timestamp: uint
  }
)

;; Receipt counter
(define-data-var receipt-counter uint u0)

;; ============================================================
;; Read-Only Functions
;; ============================================================

;; Get current exchange rate
(define-read-only (get-exchange-rate)
  (ok (var-get exchange-rate))
)

;; Estimate sBTC cost for a given STX fee
(define-read-only (estimate-sbtc-fee (stx-fee uint))
  (let (
    (rate (var-get exchange-rate))
    (base-sbtc (/ (* stx-fee u100000000) rate))
    (margin (/ (* base-sbtc FEE-MARGIN-BPS) u10000))
    (total (+ base-sbtc margin))
  )
    (ok {
      stx-fee: stx-fee,
      sbtc-cost: total,
      margin-bps: FEE-MARGIN-BPS,
      exchange-rate: rate
    })
  )
)

;; Get paymaster stats
(define-read-only (get-stats)
  (ok {
    total-fees-collected: (var-get total-fees-collected),
    total-sponsored: (var-get total-sponsored),
    exchange-rate: (var-get exchange-rate),
    paused: (var-get paused),
    stx-balance: (stx-get-balance (as-contract tx-sender))
  })
)

;; Get user's daily spend
(define-read-only (get-user-spend (user principal))
  (default-to
    { amount: u0, last-reset: u0 }
    (map-get? user-daily-spend { user: user })
  )
)

;; ============================================================
;; Public Functions
;; ============================================================

;; Pay fee in sBTC — called by user before transaction sponsorship
;; The relay watches for this event and sponsors the user's pending TX
(define-public (pay-fee (sbtc-amount uint) (memo (optional (buff 34))))
  (begin
    ;; Check not paused
    (asserts! (not (var-get paused)) ERR-PAUSED)

    ;; Validate amount
    (asserts! (>= sbtc-amount MIN-SBTC-PAYMENT) ERR-BELOW-MINIMUM)

    ;; Transfer sBTC from user to this contract
    ;; In production: (try! (contract-call? .sbtc-token transfer sbtc-amount tx-sender (as-contract tx-sender) memo))

    ;; Record the receipt
    (let (
      (receipt-id (+ (var-get receipt-counter) u1))
    )
      (map-set sponsorship-receipts
        { tx-id: receipt-id }
        {
          user: tx-sender,
          sbtc-paid: sbtc-amount,
          stx-sponsored: (/ (* sbtc-amount (var-get exchange-rate)) u100000000),
          timestamp: block-height
        }
      )
      (var-set receipt-counter receipt-id)
    )

    ;; Update stats
    (var-set total-fees-collected (+ (var-get total-fees-collected) sbtc-amount))
    (var-set total-sponsored (+ (var-get total-sponsored) u1))

    (ok true)
  )
)

;; ============================================================
;; Admin Functions (Relay/Owner Only)
;; ============================================================

;; Update exchange rate (called by relay oracle)
(define-public (set-exchange-rate (new-rate uint))
  (begin
    (asserts! (is-eq contract-caller CONTRACT-OWNER) ERR-NOT-AUTHORIZED)
    (asserts! (> new-rate u0) ERR-INVALID-AMOUNT)
    (var-set exchange-rate new-rate)
    (ok true)
  )
)

;; Deposit STX float for sponsoring transactions
(define-public (deposit-stx (amount uint))
  (begin
    (asserts! (is-eq contract-caller CONTRACT-OWNER) ERR-NOT-AUTHORIZED)
    (asserts! (> amount u0) ERR-INVALID-AMOUNT)
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    (ok true)
  )
)

;; Withdraw collected sBTC fees
(define-public (withdraw-sbtc (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq contract-caller CONTRACT-OWNER) ERR-NOT-AUTHORIZED)
    (asserts! (> amount u0) ERR-INVALID-AMOUNT)
    ;; In production: (as-contract (contract-call? .sbtc-token transfer amount tx-sender recipient none))
    (ok true)
  )
)

;; Withdraw STX from float
(define-public (withdraw-stx (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq contract-caller CONTRACT-OWNER) ERR-NOT-AUTHORIZED)
    (asserts! (> amount u0) ERR-INVALID-AMOUNT)
    (try! (as-contract (stx-transfer? amount tx-sender recipient)))
    (ok true)
  )
)

;; Pause/unpause circuit breaker
(define-public (set-paused (is-paused bool))
  (begin
    (asserts! (is-eq contract-caller CONTRACT-OWNER) ERR-NOT-AUTHORIZED)
    (var-set paused is-paused)
    (ok true)
  )
)
