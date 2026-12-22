# NEXORA Pre-Order

## Database setup
Run `supabase/migrations/20261222_pre_orders.sql` in the Supabase SQL Editor for the Supabase project connected to NEXORA.

## Included
- Pre-order records per company and branch
- Product and price snapshots
- Pickup or delivery fulfillment
- Requested-ready date and time
- Deposit and installment payment tracking
- Status flow: pending → confirmed → in_production → ready → completed
- Optional cancellation before ready

## API
The authenticated Vercel route is `POST /api/pre-orders`.
Actions: `list`, `create`, `update_status`, and `record_payment`.
Only active Owner, Manajer, or Kasir memberships can access it; non-owner accounts must be assigned to the requested branch.

## Notes
This module does not automatically reserve or deduct inventory. Production and stock reservation should be explicitly confirmed in a later workflow, to avoid silently changing current inventory behavior. Payment entries should represent funds actually received.
