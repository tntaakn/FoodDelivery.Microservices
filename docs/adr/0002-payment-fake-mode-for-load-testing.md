# payment-service has a test-only PAYMENT_FAKE_MODE for load testing

## Status

accepted

## Context

The checkout flow creates a `PENDING` order, then payment-service builds a VNPay
sandbox URL; the order only reaches `PAID`/`COOKING` after the customer pays in
their browser and VNPay calls back (`/return` + `/ipn`), which publishes
`PaymentCompletedEvent`. None of that can happen under load: VNPay is an external
third-party sandbox we must not drive with hundreds of concurrent VUs, and the
payment step needs a real browser redirect.

To load-test the full order state machine — and the `payment_completed`,
`chat_lifecycle`, and `user_profile` consumers it feeds — payment completion has
to happen without VNPay.

## Decision

Add `PAYMENT_FAKE_MODE` to payment-service, defaulting to OFF. When ON, a
test-only endpoint completes a payment by publishing a `PaymentCompletedEvent`
for the given order/txn reference immediately, bypassing VNPay entirely. The load
test calls it once the `PENDING` order is visible.

## Considered Options

- **Forge a signed VNPay IPN from k6** — exercises the real signature-verify and
  publish path with no service change, but requires k6 to reproduce VNPay's exact
  parameter ordering, encoding, and HMAC-SHA512 signing — fragile and easy to get
  subtly wrong under load.
- **PAYMENT_FAKE_MODE (chosen)** — deterministic, robust at high concurrency, no
  crypto in the test client, and we are already editing services for this work.

## Consequences

- The signature-verification branch of the real VNPay callback is NOT exercised
  by the load test; the order/consumer pipeline downstream of payment is.
- `PAYMENT_FAKE_MODE` is a payment bypass. It must remain OFF (and ideally be
  compiled out) everywhere except a local load-test run. The env var defaults to
  OFF specifically so a forgotten override fails closed.
