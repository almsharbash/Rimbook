# Rimbook Phase 11 — Numeric Defaults Cleanup

## Changes
- Removed the numeric `8` hint from employment/day-work hour inputs; replaced it with a neutral instruction.
- Removed sample numeric Telegram Bot Token and Chat ID values from integration fields.
- Removed numeric sample phone formatting from sharing and contacts fields.
- Removed sample money figures from workforce and engineering budget/actual-cost fields.
- Removed the calculator's numeric placeholder so the input does not suggest a starting value.
- Removed preset work start/end times and preset reminder/appointment times from notebook and reminders UI.
- Removed preset weekly repeat count from notebook scheduling.
- Shift creation now requires an explicitly entered start time; reminder creation requires an explicitly entered time.
- Reminders now require a user-selected category and alert timing; no default 15-minute lead is silently applied. Available alert choices include at-time and earlier intervals.
- Legacy reminders without a lead no longer silently use a 15-minute lead; they are treated as at-time alerts.
- Optional stock minimum-alert quantity starts blank (blank is treated as zero threshold only in calculation, not as entered user data).
- Added regression test scanning all app JavaScript files for numeric input placeholders and checking for removed preset schedule/reminder values.

## Verification
- JavaScript syntax check: all top-level app `.js` files passed.
- Automated test suite: 47 tests passed, 0 failed, 0 skipped.

## Scope note
This cleanup targets numeric suggestions and preset user-input values. Structural numbers used by code (limits, internal enum values, date math, UI sizing, and calculation constants) are not user data and were not blindly removed.
