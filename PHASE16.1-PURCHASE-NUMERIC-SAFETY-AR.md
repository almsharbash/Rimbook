# Rimbook — Phase 16.1: Purchase and Supplier Numeric Safety

## What changed
- Purchase payment/refund aggregation now validates each amount in safe integer cents and checks accumulated sums before using them.
- Purchase accounting reports invalid financial values explicitly rather than silently calculating an unsafe balance.
- Supplier summaries stop and mark totals invalid if an unsafe purchase or aggregate is detected.
- Purchase payment entry rejects unsafe amounts and records with unsafe current balances.
- Cancellation/refund flow revalidates safe payment/refund totals and rejects unsafe refund amounts before commit.
- Project purchase-cost aggregation uses safe cents; user-facing currency formatting displays an unavailable-calculation state for invalid numeric values.
- Added regression tests for safe payments, overflowed payment totals, supplier summary overflow, and rejected unsafe refunds.
- Phase 16.0 invoice numeric safety changes and tests are included.

## Validation
- `npm test`: 57 tests passed, 0 failed.
- Root JavaScript syntax checks: all passed.
- Offline resource audit: 50 local references; no missing files, no uncached local references, no missing precache entries.
- ZIP archive integrity check passed.

## Limitations
No real Android device/browser test was run in this phase. This archive is an updated, tested release candidate, not production certification.
