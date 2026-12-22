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

## Public customer ordering
- Share `/preorder.html?company=COMPANY_UUID&branch=BRANCH_UUID` with customers. The Pre-Order dashboard includes a **Link pelanggan** button that copies the active company/branch link.
- Customers can view active products, choose quantities, select a future date and time, add contact details and submit.
- Public submissions are inserted into the same `pre_orders` and `pre_order_items` tables and appear in the owner's existing Pre-Order list with status `pending`.
- Customer submissions are unpaid by default; payment is handled after the business confirms the order.
- The public API re-reads active product prices on submission; it does not trust prices sent by the browser.


## Payment methods and proof review
- Customer Pre-Order supports QRIS and cash. For a QRIS deposit, the customer enters the amount paid and uploads proof (JPG/PNG/WEBP/PDF, max 5 MB).
- Uploaded proof is stored in the private `pre-order-proofs` Supabase Storage bucket and marked `pending_review`; it is not counted as paid until an Owner/Manager/Cashier reviews and approves it.
- Owner dashboard provides a signed link to view proof and actions to approve/reject it. Cash orders can be paid at pickup/delivery and recorded by staff.
- Run `supabase/migrations/20261222_pre_order_payment_proofs.sql` in Supabase SQL Editor before enabling this feature.
- QRIS merchant code/image is not configured by this code change; provide the business's official QRIS image/code to display it to customers.
