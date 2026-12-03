# Architecture

Nitro Labs runs this app today as its only business. The same codebase is the one a second business, and later a storefront, should plug into. This document is the target. `docs/ROADMAP.md` is the order of work. `docs/PROJECT_HANDOFF.md` describes what the screens do today.

## Decision: evolve this stack

Keep Next.js 16, React 19, TypeScript, Prisma 6, Postgres on Supabase, and Vercel. The shop is already live on that stack. The data model is small and the money math is in tested functions. A rewrite would put sales and stock at risk for no gain the current stack cannot deliver.

What changes is the shape of the data and the boundary around it:

- Every shop row belongs to one business.
- Stock changes become explicit movements, instead of a formula spread across three tables.
- The ERP screens and a future storefront both call a versioned API. They do not share database access.

Billing, self-serve signup, and the storefront UI are out of scope until the shop runs cleanly for Nitro Labs and the data model can hold a second business without mixing rows.

## How it runs today

| Piece | Choice |
| --- | --- |
| UI | Next.js App Router server components, server actions for writes |
| Database | Supabase Postgres. Amounts are integer LKR |
| Auth | One shared username and password (`AUTH_USERNAME`, `AUTH_PASSWORD`). Session is an HMAC cookie (`AUTH_SECRET`) |
| Stock | Derived: stock-ins + adjustments − issued invoice lines |
| Cost | Latest stock-in, with extra landed cost spread over that batch. Sales store `unitCostAtSale` and do not rewrite it |
| Photos | Supabase Storage, server-side only |
| Tests | Vitest on the money and stock functions. No database required |

Routes under `src/app/(app)/`:

| Route | Purpose |
| --- | --- |
| `/dashboard` | Period summary |
| `/sales`, `/sales/[invoice]` | Ledger, new sale, invoice detail |
| `/customers`, `/customers/[customer]` | Customer list and profile |
| `/inventory` | Catalog, receive, suppliers, adjust, stock-in history |
| `/reports` | Balances, low stock, valuation, cash, profit, expenses |
| `/expenses` | Expense entry |
| `/insights` | Brand and customer totals |
| `/import` | Inventory and expense CSV |
| `/backup` | CSV export |

Print invoices live at `/invoices/[invoice]/print` and skip the app shell.

## Audit (December 2026)

The live site at `https://nl-system.vercel.app` is the production ERP. This environment could not sign in or read production rows (the public URL refused an unauthenticated fetch, and there is no database credential here). Findings below are from the code that deploys there.

### What is solid

- Invoice totals, returns, discounts, and refunds go through `invoiceFinancials` and have unit tests.
- Stock is not stored as a mutable number. Corrections are adjustments. Historical sale cost is snapshotted.
- SKUs and suppliers with history are archived instead of deleted.
- Login has a signed httpOnly cookie, a 15-minute in-memory lockout, and `AUTH_SECRET` fails closed when a password is set.
- Forms use Zod. Most writes run in a Prisma transaction.

### Security

- If `AUTH_PASSWORD` was missing in production, the request proxy skipped auth entirely. Phase 1 makes production fail closed with HTTP 503.
- Session tokens carried a timestamp but never checked it. A copied token worked after the 30-day cookie lifetime if the attacker set the cookie themselves. Phase 1 rejects expired and future-dated tokens.
- The post-login `from` path accepted `//host`, which is an open redirect. Phase 1 allows only a single-slash in-app path.
- Login limiting is still in memory and resets when a serverless instance cold-starts. Phase 1 also limits by IP, so rotating usernames on one address does not reset the counter. A shared store is still future work.
- There is one shared password and no per-person identity. Removing a person means changing the env password, and old cookies stay valid until they expire (30 days) because sessions are not stored server-side.
- `.env.example` contained the real Supabase project ref. The password was not in git. The example now uses a placeholder. Rotate the database password if that ref plus a password ever lived in a shared doc.
- CSV export and backup routes are behind the same login gate. They are not a separate public API.
- Prisma errors were returned to the browser from several actions. Phase 1 hides driver errors and still shows the validation messages the actions throw.
- Response headers now set `nosniff`, a referrer policy, `DENY` framing, and a locked-down permissions policy.

### Data integrity

- Two sales of the last unit could both pass the stock check. Nothing locked the variant row. Phase 1 locks the invoice (when there is one) and the variants inside the sale, edit, return, payment, and stock-count transactions, then re-reads before writing.
- Invoice numbers were allocated with a read-then-increment that can collide under two simultaneous sales. Phase 1 takes a transaction-scoped advisory lock per business and year.
- Marking an invoice `RETURNED` stops the stock formula from deducting that sale. Partial returns that already restocked had also written a positive adjustment, so those units were counted twice. Units returned as "do not restock" came back as well, because the whole deduction disappeared. Phase 1 writes balancing adjustments before the status flip. Invoices already saved as `RETURNED` are not rewritten automatically. See the review query in the roadmap.
- Pre-orders are allowed to drive on-hand stock negative until the goods arrive. That matches the current screen copy. It is the wrong long-term model (a pre-order should reserve incoming stock, not change what is on the shelf). It is intentionally unchanged until purchase orders exist.
- Payments were hard-deleted. Phase 1 sets `voidedAt` instead. Totals ignore removed payments. The row stays on the invoice and in the CSV export.
- Customers are unique by name. Two people with the same name become one record. That stays until customers have a real identity separate from the display name.
- SKU, invoice number, customer name, and supplier name are still unique across the whole database. Safe for one business. A second business cannot reuse those values until the uniqueness moves to `(businessId, value)`. That is a gate in the roadmap, not a silent follow-up.

### Gaps against the three goals

Day-to-day ERP: there is no purchase order, no expected arrival date, no delivery, and no separation of deposit versus balance beyond payments on an invoice. Reports exist but there is no single sales-and-profit pack the owner can trust without opening several screens. Pre-order is a flag, not a fulfillment state.

Second business later: there was no business, user, or role. Phase 1 adds them and stamps `businessId` on shop rows. The app still has one shared password. Roles are stored and not yet enforced. There is no billing.

Future storefront: the catalog is product + variant (size, color, price, photo), which is the right grain. There is no public read API, no collection, no sellable-quantity that distinguishes on-hand from reserved, and no location. The storefront must not query Postgres itself.

## Target model

One Postgres database. Isolation is `businessId` on every shop table, applied by the Prisma client in `src/lib/prisma.ts`, plus a Postgres row-security policy in a later phase so a missed query cannot cross businesses. The Nitro Labs row id is `biz_nitro_labs`. Deleting that business is restricted while shop rows point at it.

```text
Business
  Membership (role: OWNER, MANAGER, STAFF)
    AppUser

  Product
    Variant (SKU, size, color, price, photo, reorder point)
      InventoryMovement (later: receipt, sale, return, adjustment, reservation)
  Location (later: shop floor, in transit)

  Customer
  SalesOrder (today's Invoice) 
    Line, Payment, Return, Exchange
  Supplier
    PurchaseOrder (later)
      expected arrival, partial receipts
  Delivery (later, against a sales order)
  Expense
```

`Invoice` stays the name in the database so the migration does not rename live tables. In the product language it is a sales order: issued, pre-order, paid, delivered, returned, void.

Stock is an append-only ledger (`InventoryMovement`). On-hand is the sum of `qtyDelta`. Reserved pre-orders are the sum of `reservedDelta` and do not change on-hand. A receipt fills the oldest reservations first; only the surplus lands on the shelf. The old formula (stock-ins + adjustments − issued lines) is the check that the backfill matched history. Do not add a stored `currentStock` column.

Nitro Labs has one location, Shop at 190 Galle Road. The screens do not ask which location. The table is there so another business can have more than one later.

Customers may share a display name. Phone and Instagram identify them, and both are shown beside the name.

Costing stays:

```text
effective unit cost = unitCost + round(extraCost / qty)
unitCostAtSale is copied onto the line and never rewritten
```

## API boundary

ERP screens keep using server actions until the HTTP API exists. Shared calculations live in `src/lib`. New modules should follow that, so the same functions can sit behind `/api/v1` later.

The future API is the only door a storefront gets:

| Audience | Examples | Auth |
| --- | --- | --- |
| Storefront, public | Catalog, collections, variant availability (sellable qty, not the cost) | Publishable key, read-only, one business |
| Storefront, checkout | Create a sales order, record a deposit | Server key, never the shop password |
| ERP | Everything the owner does today, plus purchase orders and deliveries | User session and role |

The storefront must not receive unit cost, supplier names, or customer lists. Availability is `on hand − reserved`, and it is zero when the number would otherwise go negative. Pre-order availability comes from open purchase orders, not from negative stock.

## Phase 1 in the code

- `Business`, `AppUser`, `Membership`.
- `businessId` on every shop table, defaulting to Nitro Labs so existing writes keep working during the rollout. The Prisma extension forces the current business on reads and writes.
- The signed-in username is stored as `OWNER` of the current business. The shared env password still signs that owner in. Every other person is a membership. `src/lib/permissions.ts` is the only allow-list, and pages, actions, and cookie routes call `requireCapability` before they read or write. Cost and profit are removed before a restricted role receives a payload. The activity log is append-only.
- Session expiry, open-redirect block, production auth fail-closed, IP login throttle, safer error text, framing headers.
- Row locks on stock and payment changes. Advisory lock on invoice numbers.
- Full-return stock balancing. Payments are voided, not deleted.

Apply `prisma/migrations/20261202120000_tenant_foundation/migration.sql` before deploying this version. The reverse steps are commented at the bottom of that file. They drop the new columns and tables only. They do not delete products, sales, or payments.

## What not to do

- Do not wipe or reseed production to "start clean".
- Do not turn on a second business until composite uniqueness and the column default are removed (roadmap phase 2).
- Do not point a storefront at the database.
- Do not delete financial or stock rows. Archive, void, or append a movement.
