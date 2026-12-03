# Roadmap

Nitro Labs first. A second business only after the shop's own stock, cash, and purchases are trustworthy. The storefront waits until the API boundary exists. Billing waits until a second business is actually being onboarded by hand.

Each phase is shippable on its own. Do not start a later phase by rewriting the app.

## Phase 1 — Safe daily use and a business boundary

**This is the current change.**

- Production refuses to boot the shop without `AUTH_PASSWORD`. Sessions expire after 30 days. Login cannot redirect off-site. Login attempts are limited per IP as well as per username.
- Sales, edits, returns, payments, and stock counts lock the rows they change, so two clicks cannot sell the last unit twice or over-collect a balance.
- Invoice numbers are allocated under a lock.
- A full return no longer double-counts stock that was already restocked, and it no longer puts "do not restock" units back on the shelf.
- Removed payments stay in the database with `voidedAt` set. Balances ignore them.
- `Business`, `AppUser`, and `Membership` exist. Every shop table has `businessId`. The migration attaches existing rows to Nitro Labs (`biz_nitro_labs`) and does not delete them.

### Apply the migration before deploy

This agent did not run the SQL against production and did not change Vercel env vars.

1. Take a Supabase backup (or confirm point-in-time recovery is on).
2. Run `prisma/migrations/20261202120000_tenant_foundation/migration.sql` against the **direct** database URL, in one transaction. Read it first. It only adds tables and columns and backfills `businessId`.
3. Confirm `SELECT count(*) FROM "Business"` is 1 and a sample of `Product."businessId"` is `biz_nitro_labs`.
4. Deploy this version. If the migration has not been applied, pages fail rather than writing unscoped rows.
5. Sign in once. That creates the owner membership for the env username.
6. Sell nothing as a test until you have checked one known SKU's on-hand quantity and one known invoice balance. They should match the pre-migration numbers, except invoices you had already marked returned after a partial restock (see the review query below).

The migration history table is still not baselined (`docs/NEXT_STEPS.md`). After the SQL succeeds, record it without running it again:

```bash
npx prisma migrate resolve --applied 20261202120000_tenant_foundation
```

To undo the schema change, use the commented reverse steps at the bottom of the migration file. Take a fresh backup first. The reverse drops the new columns and tables. It does not delete products, invoices, payments, or stock.

### Already-returned invoices

New full returns are balanced in the app. Rows that were marked returned **before** this deploy are not rewritten. Review them before changing stock:

```sql
SELECT i."invoiceNo", s."variantId", s."qtyDelta", s.notes, s.reason
FROM "StockAdjustment" s
JOIN "Invoice" i
  ON s.notes = 'Return on ' || i."invoiceNo"
WHERE i.status = 'RETURNED'
  AND s.reason = 'Customer return'
  AND s."qtyDelta" > 0;
```

If that returns rows, those SKUs may be overstated by `qtyDelta`. Do not auto-insert reversals. Decide with the owner, then append a negative adjustment with a note that points at the invoice. Do not edit the old adjustment.

## Phase 2 — Stock that matches the shelf

**This is the current change.** Phase 1 is on main. Apply `prisma/migrations/20261202180000_stock_ledger/migration.sql` in one transaction before deploying this version. The file checks that every SKU's on-hand matches the old formula and rolls back if it does not. Re-run `scripts/verify-stock-ledger.sql` any time. The old SQLite-era migration history is still not safe to replay; record this file with `prisma migrate resolve --applied` the same way as Phase 1. Existing returns on invoices 26015 and 26016 were reviewed and are left unchanged.

The bullets below are the original phase. The pull request covers them, plus customer identity (phone or Instagram, names may repeat) and the delivery stages Awaiting shipment, Preparing, Dispatched, Delivered. Purchase orders are still Phase 3. Public storefront SKUs stay undecided.

- Introduce `InventoryMovement` (receipt, sale, return, adjustment, reservation) and backfill it from stock-ins, adjustments, and invoice lines. Keep the old tables until the new on-hand figure matches for every SKU.
- On-hand and reserved are different numbers. A pre-order reserves incoming or future stock. It does not push on-hand negative.
- Add `Location`, with one default location ("Shop") on every existing movement.
- Move uniqueness of SKU, invoice number, customer name, and supplier name to `(businessId, value)`.
- Drop the `biz_nitro_labs` column default once every write sets `businessId` itself.
- Add Postgres row security as a backstop to the Prisma filter.
- Re-baseline Prisma migration history so `migrate deploy` is the normal path.
- Repair script for the returned-invoice review above, dry-run by default, applied only after the owner accepts the list.

Do not create a second business before this phase. Global uniqueness and the column default would either collide or silently file the new shop's rows under Nitro Labs.

## Phase 3 — Purchases, deposits, deliveries

**This is the current change.** Apply `prisma/migrations/20261202190000_purchase_orders/migration.sql` in one transaction before deploying. It adds purchase orders, supplier payments, and delivery fields. It does not rewrite existing sales or stock. Check with `scripts/verify-purchase-orders.sql`. Customer name identity and the pre-order screen redesign are already done or sitting in a separate pull request.

The bullets below are the original phase.

- Suppliers get purchase orders: lines, expected arrival date, partial receipts. A receipt creates the stock movement and keeps the link.
- Deposits stay as payments. The balance due is what it is today. Add a deposit flag or type so a pre-order deposit is obvious on the invoice and in cash reports.
- Deliveries: pending, shipped, collected, with a date. Status changes do not delete the order.
- Customers are no longer unique by name alone. Match on phone or Instagram when the owner picks an existing person, and allow two people to share a name.

## Phase 4 — Sales and profit the owner can read

**This is the current change.** One Sales & profit page replaces the old all-time report. It uses the same invoice math as the sales screen. Apply `prisma/migrations/20261202220000_sales_channel/migration.sql` before deploying if it is not already on the database. It adds an optional sales channel, a Card payment method, and three indexes. Old invoices stay unassigned. Check with `scripts/verify-sales-report.sql`.

The bullets below are the original phase.

- One report pack: revenue, cost, gross profit, expenses, net, cash collected, refunds, outstanding deposits. Split by in-stock versus pre-order, and by brand.
- Low stock uses the reorder point (already on the SKU) minus incoming purchase-order quantity.
- CSV export stays, scoped to the business, including voided payments (already exported).

## Phase 5 — API for the ERP and a future storefront

**This is the current change.** People sign in with their own password. The shared owner login still works. Roles are enforced on the server. Marketing sees selling prices and not cost. Sales managers can void, refund, and adjust stock, and never see cost. Activity is an owner-only append-only log. New products start as Draft. Discount codes apply in the shop as well as on the future storefront, and revenue is net of that discount. Apply `prisma/migrations/20261203030000_roles_audit_catalog/migration.sql` on a database you control before deploying. This change did not apply it to production. Check with `scripts/verify-roles-audit.sql`. See `docs/api-and-mcp-plan.md`.

The bullets below are the original phase.

- `/api/v1` over the same `src/lib` rules. No second copy of the money math.
- Public catalog: products, variants, collections, sellable quantity. No cost, no suppliers, no customer list.
- Checkout creates a sales order in this ERP (pre-order capable) and records the deposit.
- The storefront is a separate app. It does not open a database connection.

Still no storefront pages in this repo during this phase. Only the contract and the read models.

## Phase 6 — People and permissions

- Replace the shared env password with a user record and a password or magic link.
- Enforce `OWNER`, `MANAGER`, and `STAFF` on server actions and on `/api/v1`.
- Append an audit row for price changes, stock adjustments, voids, and refunds: who, when, what changed.
- Turn off the "any signed-in username becomes OWNER" behavior in `src/lib/actor.ts`.

## Phase 7 — A second business, still no billing

- Create a business, its owner membership, and its settings (currency, timezone, invoice prefix, which payment methods appear).
- Confirm a SKU that exists in Nitro Labs can also exist in the new business, and that neither shop can read the other.
- No subscriptions, no invoices to the software customer, no public signup. Onboarding is manual.

## Phase 8 — Storefront

- Sportswear catalog with collections and size/color variants.
- Live sellable quantity from Phase 5.
- Checkout hands the order to the ERP. Fulfillment, returns, and stock stay in the ERP.

## Explicitly not now

- Payment gateway billing for the software itself.
- Multi-warehouse optimization, barcode hardware, or accounting-package sync.
- Rewriting the UI kit or moving off Prisma.

## Decisions needed from the owner

These do not block Phase 1. They do block later phases.

1. **Database.** Confirm point-in-time recovery is enabled, then apply the Phase 1 SQL (or ask for it to be applied with a direct-connection credential). This environment does not have `DATABASE_URL`.
2. **Production auth.** `AUTH_PASSWORD` and `AUTH_SECRET` must already be set on Vercel. After this deploy, a missing password takes the site offline instead of leaving it open.
3. **Pre-orders.** Today they are allowed to make on-hand stock negative until the shipment arrives. Phase 2 changes that to a reservation. Confirm that is what you want before that phase.
4. **Full returns already in the database.** Run the review query above if you have marked invoices returned after a partial return. Say which of those units are really back on the shelf.
5. **Customers with the same name.** Should two buyers be allowed to share a display name if their phone or Instagram differs?
6. **Locations.** Is everything one shop, or is there also stock in transit / at home that should not show as sellable in-store?
7. **Deliveries.** Which states do you actually use (courier booked, handed to customer in store, customer collected)?
8. **Who else will log in,** and what they must not be able to do (refunds, stock counts, price edits). That decides Phase 6 roles.
9. **Storefront.** Which catalog should be public (all active SKUs, or only a collection you mark)? Any SKU that must never show online?
