# Rollback note: payout clawback + disputes + stripe-sync (2026-12-09)

What changed
1. DB migration 20261209240000_payout_clawback.sql: kind check allows 'dispute' and 'dispute_reversal'; creator_payouts carries
   deficits forward (new columns disputes, carried_in, carried_out); creator_stats counts only payments as gross.
2. Edge function stripe-sync v3 (deployed from this repo at main + this PR): dispute events, fee fill with BRL conversion
   (also looks up one-time checkout sessions), cursor now advances on quiet runs.

Undo, in this order
A. Function: redeploy the previous source. Two choices, both in /workspace/dona-cida/backups/payouts-2026-12-09/stripe-sync/
   (that folder is the exact live v2: entrypoint source/index.ts, verify_jwt false). v2 has NO fee fill and NO full-refund
   revoke. If you want the version from before this change but with those, deploy repo main at 91a4c64 instead.
B. Views: run rollback_views.sql (same folder). It restores creator_payouts without the new columns and the old creator_stats.
   Nothing in the ledger is edited or deleted by this change or by the rollback. Any 'dispute' rows already written stay in the
   ledger; the old views would count them as gross, so don't roll back the views after real disputes exist.
C. Originals of the live view and function definitions: views.json and functions.json in the same folder.
